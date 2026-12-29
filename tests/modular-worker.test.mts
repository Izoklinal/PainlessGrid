import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkerPageReader,workerColumns} from '../src/engine/modularWorker.js';
import type {WorkerColumn,ModularWorkerRequest,ModularWorkerResponse} from '../src/engine/modularWorker.js';
import {createWorkerMessageHandler} from '../src/worker-runtime.js';
import {createWorkerDataSource} from '../src/workerDataSource.js';
import type {DataSourceRequest} from '../src/engine/modularSource.js';
type Row={id:number;brand:string;price:number|null;date:Date};
const q:DataSourceRequest={offset:0,limit:2,sort:[],quickFilters:[],advancedFilters:null};
const rows:Row[]=[
    {id:1,brand:'Alpha',price:0,date:new Date('2026-01-03')},
    {id:2,brand:'Beta',price:null,date:new Date('2026-01-02')},
    {id:3,brand:'Alpha',price:-5,date:new Date('2026-01-01')},
    {id:4,brand:'Alpha',price:0,date:new Date('2026-01-04')},
];
const columns:WorkerColumn<Row>[]=[{id:'brand',field:'brand'},{id:'cost',field:'price'},{id:'date',field:'date'}];
test('worker query: stable global sorting, quick and typed filters, null/zero/negative/date, paging',()=>{
    const read=createWorkerPageReader(rows,workerColumns(columns));
    const query:DataSourceRequest={...q,sort:[{columnId:'cost',direction:'asc'}]};
    assert.deepEqual(read(query).rows.map(r=>r.id),[3,1]);
    assert.deepEqual(read({...query,offset:2}).rows.map(r=>r.id),[4,2]);
    assert.deepEqual(read({...query,quickFilters:[{columnId:'brand',value:' ALPHA '}]}).rows.map(r=>r.id),[3,1]);
    const advanced={version:1 as const,search:'Alpha',filters:[{columnId:'cost',mode:'or' as const,clauses:[{type:'number' as const,operator:'lt' as const,value:'0'},{type:'number' as const,operator:'equals' as const,value:'0'}]},{columnId:'date',mode:'and' as const,clauses:[{type:'date' as const,operator:'lt' as const,value:'2026-01-04'}]}]};
    assert.deepEqual(read({...query,advancedFilters:advanced}).rows.map(r=>r.id),[3,1]);
    assert.deepEqual(read({...query,advancedFilters:{...advanced,filters:[{columnId:'cost',mode:'and',clauses:[],selectedKeys:[]}]}}),{total:0,rows:[]});
    assert.deepEqual(rows.map(r=>r.id),[1,2,3,4]);
    assert.throws(()=>read({...q,sort:[{columnId:'unknown',direction:'asc'}]}),/Недоступная/);
    assert.throws(()=>workerColumns([columns[0],columns[0]]),/Некорректная/);
    assert.throws(()=>read({...q,offset:-1}),/Некорректный/);
});
test('worker cache: 100k observations evaluated once per changed query; pagination reuses result',()=>{
    const data=Array.from({length:100000},(_,id)=>({id,value:id%100}));
    let reads=0;
    const read=createWorkerPageReader(data,[{id:'v',width:100,getValue:r=>{reads++;return r.value;}}]);
    const query:DataSourceRequest={...q,sort:[{columnId:'v',direction:'desc'}]};
    assert.equal(read(query).total,data.length);
    assert.equal(reads,data.length);
    assert.equal(read({...query,offset:99998}).rows.length,2);
    assert.equal(reads,data.length);
    read({...query,sort:[{columnId:'v',direction:'asc'}]});
    assert.equal(reads,2*data.length);
});
test('worker runtime: explicit init, structured clone and error recovery',()=>{
    const messages:ModularWorkerResponse<Row>[]=[];
    const handle=createWorkerMessageHandler<Row>(m=>messages.push(structuredClone(m)));
    handle({kind:'query',id:1,query:q});
    assert.equal(messages.pop()?.kind,'error');
    handle({kind:'init',rows:structuredClone(rows),columns});
    assert.deepEqual(messages.pop(),{kind:'ready'});
    handle({kind:'query',id:2,query:q});
    const result=messages.pop();
    assert.equal(result?.kind,'result');
    if(result?.kind==='result')assert.ok(result.page.rows[0].date instanceof Date);
    handle({kind:'query',id:3,query:{...q,limit:0}});
    assert.equal(messages.pop()?.kind,'error');
    handle({kind:'query',id:4,query:q});
    assert.equal(messages.pop()?.kind,'result');
});
class FakeWorker extends EventTarget{
    sent:ModularWorkerRequest<Row>[]=[];
    terminated=false;
    postMessage(m:ModularWorkerRequest<Row>){this.sent.push(structuredClone(m));}
    terminate(){this.terminated=true;}
    emit(m:ModularWorkerResponse<Row>){this.dispatchEvent(new MessageEvent('message',{data:structuredClone(m)}));}
}
const page={rows:rows.slice(0,2),total:4};
test('worker client: latest-only queue, abort, one init, stale responses and cleanup',async()=>{
    const fake=new FakeWorker();
    const client=createWorkerDataSource({rows,columns,createWorker:()=>fake as unknown as Worker,timeoutMs:0});
    const a=new AbortController(),b=new AbortController(),c=new AbortController();
    const first=client.source(q,a.signal);
    const firstRejected=assert.rejects(first,{name:'AbortError'});
    assert.equal(fake.sent.length,1);
    fake.emit({kind:'ready'});
    assert.equal(fake.sent.length,2);
    a.abort();
    const second=client.source({...q,offset:2},b.signal);
    const secondRejected=assert.rejects(second,{name:'AbortError'});
    const third=client.source(q,c.signal);
    assert.equal(fake.sent.length,2);
    fake.emit({kind:'result',id:1,page});
    assert.equal(fake.sent.length,3);
    assert.equal(fake.sent[2].kind,'query');
    fake.emit({kind:'result',id:1,page}); // stale duplicate
    fake.emit({kind:'result',id:3,page});
    assert.deepEqual(await third,page);
    await firstRejected;await secondRejected;
    assert.equal(fake.sent.filter(m=>m.kind==='init').length,1);
    const fourth=client.source(q,new AbortController().signal);
    const rejected=assert.rejects(fourth,{name:'AbortError'});
    client.dispose();await rejected;assert.equal(fake.terminated,true);
});
test('worker client: timeout and worker crash reset the transport, retry starts fresh',async()=>{
    const workers:FakeWorker[]=[];
    const client=createWorkerDataSource({rows,columns,createWorker:()=>{const f=new FakeWorker();workers.push(f);return f as unknown as Worker;},timeoutMs:20});
    await assert.rejects(client.source(q,new AbortController().signal),/время ожидания/);
    assert.equal(workers[0].terminated,true);
    const second=client.source(q,new AbortController().signal);
    const rejection=assert.rejects(second,/Ошибка Web Worker/);
    workers[1].dispatchEvent(new Event('error'));await rejection;
    const third=client.source(q,new AbortController().signal);
    workers[2].emit({kind:'ready'});
    workers[2].emit({kind:'result',id:3,page});
    assert.deepEqual(await third,page);
    client.dispose();
});
test('worker client: initialization clone error and malformed response do not leave requests pending',async()=>{
    const failed=new FakeWorker();
    failed.postMessage=()=>{throw new DOMException('Cannot clone','DataCloneError');};
    const normal=new FakeWorker();let creates=0;
    const client=createWorkerDataSource({rows,columns,createWorker:()=> (++creates===1?failed:normal) as unknown as Worker,timeoutMs:0});
    await assert.rejects(client.source(q,new AbortController().signal),{name:'DataCloneError'});
    assert.equal(failed.terminated,true);
    const second=client.source(q,new AbortController().signal);
    const rejection=assert.rejects(second,/Некорректный ответ/);
    normal.dispatchEvent(new MessageEvent('message',{data:'invalid'}));
    await rejection;assert.equal(normal.terminated,true);
});
