import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
    parseTsv,prepareEdits,reverseEdits,checkHistory,parseEditValue,buildPivot,pivotValues,readGridState,
} from '../src/core.ts';

const rows = [{id:1,brand:'A',subject:'X',price:1,units:2},{id:2,brand:'A',subject:'Y',price:4,units:3},{id:3,brand:'A',subject:'Y',price:7,units:5},
    {id:4,brand:'B',subject:'X',price:12,units:10}];
const columns = ['brand','subject','price','units'].map((id,i)=>({
    id, width:100, getValue:r=>r[id],editable:i>1, editor:'number',
    validateEdit:v=>v<0?'negative':null,
}));
const config={row:'brand',column:'subject',value:'price',aggregate:'avg',weight:'units'};
test('sparse pivot, weighted and nonadditive margins, presets',()=>{
    const pivot=buildPivot(rows,columns,config);
    assert.deepEqual([...pivotValues(pivot)],[['A',1,5.5,4],['B',12,undefined,12],['Итого',6.5,5.5,6]]);
    assert.equal(buildPivot(rows,columns,{...config,aggregate:'weightedAvg'}).totals.total,169/20);
    assert.deepEqual(readGridState({pivot:config}).pivot,config);
    assert.throws(()=>buildPivot(rows,columns,{...config,row:'bad'}));
    assert.throws(()=>buildPivot(rows,columns,{...config,column:'brand'}));
});
test('TSV parsing, number parsing and dates',()=>{
    assert.deepEqual(parseTsv('a\t"b\tc"\r\n"abc\nxyz"\t"a""b"\r\n'),[['a','b\tc'],['abc\nxyz','a"b']]);
    assert.deepEqual(parseTsv(''),[['']]);
    assert.deepEqual(parseTsv('a\t\t'),[['a','','']]);
    assert.throws(()=>parseTsv('"a'));
    assert.equal(parseEditValue(columns[2],rows[0],'1 000,5'),1000.5);
    assert.throws(()=>parseEditValue(columns[2],rows[0],'NaN'));
    assert.throws(()=>parseEditValue({...columns[2],editor:'date'},rows[0],'2025-02-29'));
    assert.equal(parseEditValue({...columns[2],editor:'boolean'},rows[0],'Да'),true);
    assert.throws(()=>parseEditValue({...columns[2],editor:['a','b']},rows[0],'c'));
});
test('atomic edits, reverse selection, user locks and history conflict checks',()=>{
    const range={anchor:{row:1,column:3},focus:{row:0,column:2}};
    const prepare=block=>prepareEdits(rows,columns,r=>r.id,range,block);
    assert.throws(()=>prepare([['5','7'],['9','-1']]),/negative/);
    assert.throws(()=>prepare([['5','7'],['9']]));
    assert.throws(()=>prepare([['5','7','9']]));
    assert.throws(()=>prepareEdits(rows,columns,r=>r.id,{...range,focus:{row:0,column:0}},[['2']]));
    const edits=prepare([['42']]);
    assert.equal(edits.length,4);assert.equal(rows[0].price,1);
    checkHistory(rows,columns,r=>r.id,edits);
    assert.throws(()=>checkHistory(rows,columns,r=>r.id,reverseEdits(edits)));
    assert.deepEqual(reverseEdits(reverseEdits(edits)),edits);
});
test('server query validation, pagination cache and sort over the whole provider',async()=>{
    const {localPageReader,gridQuery,validatePage}=await import('../src/core.ts');
    const state=readGridState({sort:[{columnId:'price',direction:'desc'}],filters:{unknown:{clauses:[{operator:'empty',value:''}]}}});
    const request={...gridQuery(state,columns),offset:0,limit:2};
    assert.deepEqual(request.filters,{});
    const reader=localPageReader(rows,columns);
    assert.deepEqual(reader(request).rows.map(r=>r.id),[4,3]);
    assert.deepEqual(reader({...request,offset:2}).rows.map(r=>r.id),[2,1]);
    assert.throws(()=>validatePage({rows,total:1},request));
    assert.equal(validatePage(reader(request),request).total,4);
});
