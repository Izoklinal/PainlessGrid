import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyGridEdits} from '../src/engine/modularEdit.js';
import {reverseEdits,prepareEdits} from '../src/engine/edit.js';
type Row={id:number;price:number;brand:string};
const rows:Row[]=[{id:1,price:0,brand:'A'},{id:2,price:17,brand:'B'}];
const cols=[
    {id:'price',width:100,editable:true,editor:'number' as const,getValue:(r:Row)=>r.price,setValue:(r:Row,v:unknown)=>({...r,price:Number(v)}),validateEdit:(v:unknown)=>typeof v==='number'&&v>=0?null:'invalid'},
    {id:'brand',width:100,editable:true,getValue:(r:Row)=>r.brand,setValue:(r:Row,v:unknown)=>({...r,brand:String(v)})}
];
const id=(r:Row)=>r.id;
test('modular edits apply atomically by identity and undo without changing source',()=>{
    const edits=prepareEdits(rows,cols,id,{anchor:{row:0,column:0},focus:{row:1,column:1}},[['25','C'],['30','D']]);
    const result=applyGridEdits([...rows].reverse(),cols,id,edits);
    assert.deepEqual(result,[{id:2,price:30,brand:'D'},{id:1,price:25,brand:'C'}]);
    assert.deepEqual(rows,[{id:1,price:0,brand:'A'},{id:2,price:17,brand:'B'}]);
    assert.deepEqual(applyGridEdits(result,cols,id,reverseEdits(edits)),[...rows].reverse());
    assert.throws(()=>applyGridEdits(rows,cols,id,reverseEdits(edits)),/Данные изменились/);
    assert.throws(()=>applyGridEdits(rows,[{...cols[0],setValue:(r:Row)=>({...r,id:99}),},cols[1]],id,edits),/ID строки/);
    assert.throws(()=>applyGridEdits(rows,[{...cols[0],setValue:(r:Row)=>r},cols[1]],id,edits),/не записал значение/);
});
test('null and empty strings remain distinct raw values',()=>{
    const source=[{id:1,value:null as string|null}];
    const column={id:'value',width:100,editable:true,getValue:(r:typeof source[number])=>r.value,setValue:(r:typeof source[number],v:unknown)=>({...r,value:v as string|null})};
    const edit={rowId:1,columnId:'value',previous:null,value:''};
    assert.equal(applyGridEdits(source,[column],r=>r.id,[edit])[0].value,'');
    assert.throws(()=>applyGridEdits(source,[column],r=>r.id,[{...edit,previous:''}]),/Данные изменились/);
    assert.throws(()=>applyGridEdits(source,[{...column,setValue:r=>r}],r=>r.id,[edit]),/не записал значение/);
});
