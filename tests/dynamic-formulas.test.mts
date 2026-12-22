import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFormula, compileFormulas, readFormulaSchema, mergeFormulaDefinitions, readGridState, gridQuery, localPageReader, defaultGridState, buildGridView, columnTotals } from '../src/core.ts';

const cols=[{id:'price',width:100,getValue:r=>r.price},{id:'cost',width:100,getValue:r=>r.cost},{id:'brand',width:100,getValue:r=>r.brand}];
const rows=[{price:100,cost:120,brand:'A'},{price:200,cost:80,brand:'B'}];
const schema=readFormulaSchema({version:1,columns:[
    {id:'profit',label:'Прибыль',expression:'[price]-[cost]',format:'rubles',width:160,aggregate:'sum'},
    {id:'status',label:'Статус',expression:'IF([profit]<0;"Убыток";"Прибыль")',valueType:'text'},
    {id:'positive',label:'Плюс',expression:'[profit]>0',valueType:'boolean'},
]});
test('typed functions, comparisons, lazy IF, decimal comma and invalid programs',()=>{
    const evalExpr=s=>parseFormula(s).evaluate(()=>null);
    assert.equal(evalExpr('IF(1<2;ROUND(2,555;2);1/0)'),2.56);
    assert.equal(evalExpr('COALESCE(1/0; 7)'),7);
    assert.equal(evalExpr('CONCAT("A";"B";2)'), 'AB2');
    assert.equal(evalExpr('AND(TRUE;NOT(FALSE);2>=2)'),true);
    assert.equal(evalExpr('MAX(2;3;4)'),4);
    assert.equal(evalExpr('NULL+1'),null);
    assert.throws(()=>evalExpr('window.alert(1)'));
    assert.throws(()=>evalExpr('UNKNOWN(1)'));
    assert.throws(()=>evalExpr('IF(TRUE;1)'));
    assert.equal(evalExpr('MIN(1,5; 2)'),1.5);
});
test('remote schema and typed values work in filtering, sorting, aggregation and manual paging',()=>{
    const local=[{id:'profit',label:'wrong',expression:'999'},{id:'calc:1',label:'double',expression:'[profit]*2'}];
    const merged=mergeFormulaDefinitions(local,schema.columns);
    const compiled=compileFormulas(cols,merged,new Set(schema.columns.map(f=>f.id)));
    assert.equal(compiled.errors.size,0);
    assert.deepEqual(compiled.computed.map(f=>f.getValue(rows[0])),[-20,'Убыток',false,-40]);
    assert.deepEqual(compiled.computed.map(f=>f.getValue(rows[1])),[120,'Прибыль',true,240]);
    const all=[...cols,...compiled.computed.map(f=>({...f,width:f.width??140}))];
    const state={...defaultGridState(),formulas:local,filters:{status:{mode:'and',clauses:[{operator:'equals',value:'Прибыль'}]}},sort:[{columnId:'profit',direction:'desc'}]};
    assert.deepEqual(buildGridView(rows,all,state,undefined).rows,[rows[1]]);
    assert.equal(columnTotals(rows,all,{}).get('profit'),100);
    const query=gridQuery(state,cols,schema.columns);
    assert.deepEqual(localPageReader(rows,cols)({...query,offset:0,limit:10}).rows,[rows[1]]);
    assert.equal(query.formulas.find(f=>f.id==='profit').expression,'[price]-[cost]');
    assert.equal(readGridState({formulas:[{id:'calc:1',label:'text',expression:'"text"',valueType:'text',format:'number',width:170}]}).formulas[0].valueType,'text');
});
test('managed formulas cannot depend on personal definitions; invalid schema rejected atomically',()=>{
    const managed=[{id:'published',label:'published',expression:'[calc:1]'}];
    const local=[{id:'calc:1',label:'local',expression:'10'}];
    const result=compileFormulas(cols,mergeFormulaDefinitions(local,managed),new Set(['published']));
    assert.match(result.errors.get('published'),/Общая формула/);
    assert.equal(result.computed[0].id,'calc:1');
    assert.throws(()=>readFormulaSchema({version:2,columns:[]}));
    assert.throws(()=>readFormulaSchema({version:1,columns:[schema.columns[0],schema.columns[0]]}));
    assert.throws(()=>readFormulaSchema({version:1,columns:[{id:'x]',label:'bad',expression:'1'}]}));
});
