import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composeRowLayout,expandableIds,readRowLayoutState,rowPins} from '../src/engine/modularRowLayout.js';
import {partitionPinnedRows} from '../src/model.js';
type Row={id:string|number;children?:Row[]};
const rows:Row[]=[{id:1,children:[{id:'1'}]},{id:2},{id:3}];
const options={rows,getRowId:(r:Row)=>r.id,getChildren:(r:Row)=>r.children,expandedIds:new Set([1]),rowHeight:(r:Row)=>r.id==='1'?72:32};
test('typed row IDs, invalid persisted values and height limits',()=>{
    const s=readRowLayoutState({version:1,pins:[{id:1,side:'top'},{id:'1',side:'bottom'},{id:2,side:'bad'}],heights:[{id:1,height:9999},{id:3,height:0},{id:2,height:Infinity}],expanded:[1,1,'1',null]});
    assert.deepEqual(rowPins(s),{'number:1':'top','string:1':'bottom'});
    assert.deepEqual(s.heights,[{id:1,height:480},{id:3,height:32}]); // zero falls back to default
    assert.deepEqual(s.expanded,[1,'1']);
});
test('nested row layout, variable geometry and pinned order',()=>{
    const layout=composeRowLayout(options);
    assert.deepEqual(layout.positions.map(p=>[p.id,p.start,p.end]),[[1,0,32],['1',32,104],[2,104,136],[3,136,168]]);
    const p=partitionPinnedRows(layout,{'number:3':'top','string:1':'bottom'});
    assert.deepEqual([...p.top,...p.body.positions,...p.bottom].map(r=>r.id),[3,1,2,'1']);
    assert.equal(p.topHeight+p.body.totalHeight+p.bottomHeight,168);
    assert.deepEqual(expandableIds(rows,options.getRowId,options.getChildren),[1]);
    assert.throws(()=>expandableIds([{id:1,children:[{id:1}]}],options.getRowId,options.getChildren),/duplicate/);
});
test('group headers survive detail expansion and variable height',()=>{
    const base=composeRowLayout({...options,expandedIds:new Set<number>()});
    const group={kind:'group' as const,id:'g',columnId:'brand',label:'A',count:3,depth:0,expanded:true,summaries:[],start:0,end:36,height:36};
    const layout=composeRowLayout(options,{positions:[group,...base.positions],totalHeight:132});
    assert.deepEqual(layout.positions.map(p=>p.id),['g',1,'1',2,3]);
    assert.equal(layout.totalHeight,204);
    assert.equal(layout.positions[2].start,68);
});
test('100k observations with 100 expanded details keep offsets and count',()=>{
    const large=Array.from({length:100000},(_,id):Row=>({id,...(id<100?{children:[{id:'detail:'+id}]}:{})}));
    const layout=composeRowLayout({...options,rows:large,expandedIds:new Set(Array.from({length:100},(_,i)=>i)),rowHeight:32});
    const p=partitionPinnedRows(layout,{'number:99999':'top','number:99998':'bottom'});
    assert.equal(p.body.positions.length,100098);
    assert.equal(p.top[0].id,99999);
    assert.equal(p.bottom[0].id,99998);
    assert.equal(p.topHeight+p.body.totalHeight+p.bottomHeight,100100*32);
});
