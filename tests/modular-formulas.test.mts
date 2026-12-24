import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileModularFormulas,previewModularFormula,readFormulaState} from '../src/engine/modularFormulas.js';
import {columnTotals} from '../src/gridModel.js';
import type {FormulaDefinition} from '../src/gridModel.js';

type Row={id:number;price:number|null;quantity:number};
const rows:Row[]=[{id:1,price:10,quantity:2},{id:2,price:-5,quantity:1},{id:3,price:null,quantity:0},{id:4,price:0,quantity:3}];
const cols=[
    {id:'price',width:100,getValue:(r:Row)=>r.price},
    {id:'quantity',width:100,getValue:(r:Row)=>r.quantity},
];
const definitions:FormulaDefinition[]=[{id:'net',label:'Net',expression:'[price]*[quantity]',totalExpression:'SUM([net])/SUM([quantity])'},{id:'category',label:'Category',expression:'IF(ISNULL([net]);"Нет";IF([net]<0;"Минус";"Плюс"))',valueType:'text'}];
test('derived values, weighted totals, null and zero, chained formula previews',()=>{
    const result=compileModularFormulas(cols,definitions,[]);
    assert.equal(result.errors.size,0);
    const net=result.computed[0],cat=result.computed[1];
    assert.deepEqual(rows.map(net.getValue),[20,-5,null,0]);
    assert.deepEqual(rows.map(cat.getValue),['Плюс','Минус','Нет','Плюс']);
    assert.equal(net.getTotal!(rows),2.5);
    assert.equal(net.getTotal!([]),null);
    const preview=previewModularFormula(cols,rows,definitions,[],'net');
    assert.deepEqual(preview.samples,[20,-5,null,0]);assert.equal(preview.total,2.5);
});
test('schema validation, collisions, reserved IDs, cycles and protected managed dependencies',()=>{
    assert.throws(()=>readFormulaState({version:1,columns:[...definitions,definitions[0]]}),/Повторяющийся/);
    assert.throws(()=>readFormulaState({version:1,columns:[{...definitions[0],id:'__pg_row_numbers__'}]}),/Зарезервированный/);
    const managed=[{id:'net',label:'Shared',expression:'[price]*3'},{id:'bad',label:'Bad',expression:'[category]'}];
    const result=compileModularFormulas(cols,definitions,managed);
    assert.equal(result.computed.find(c=>c.id==='net')?.getValue(rows[0]),30);
    assert.match(result.errors.get('bad')!,/Общая формула/);
    assert.equal(compileModularFormulas(cols,[{id:'a',label:'a',expression:'[b]'},{id:'b',label:'b',expression:'[a]'}],[]).errors.size,2);
    assert.equal(compileModularFormulas(cols,[{id:'price',label:'Collision',expression:'1'}],[]).errors.size,1);
});
test('100k observations: derived partial sums and preview do not walk the DOM',()=>{
    const data=Array.from({length:100000},(_,id)=>({id,price:id%10,quantity:1}));
    const result=compileModularFormulas(cols,definitions,[]);
    const effective=result.computed.map(c=>({...c,width:100}));
    assert.equal(columnTotals(data,effective,{},[...cols,...effective]).get('net'),4.5);
    assert.equal(previewModularFormula(cols,[],definitions,[],'net').total,null);
});
