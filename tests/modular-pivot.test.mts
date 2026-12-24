import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildModularPivot,emptyPivot,readPivotState,modularPivotValues,modularPivotHeaders,sortModularPivot} from '../src/engine/modularPivot.ts';
import {compileModularFormulas} from '../src/engine/modularFormulas.ts';

const rows=[
    {brand:'A',kind:'X',profit:10,turnover:100},
    {brand:'A',kind:'Y',profit:-5,turnover:20},
    {brand:'B',kind:'X',profit:0,turnover:40},
    {brand:'B',kind:'X',profit:null,turnover:0},
    {brand:'B',kind:'Y',profit:20,turnover:80},
    {brand:null,kind:'Y',profit:0,turnover:0},
];
const columns=['brand','kind','profit','turnover'].map(id=>({id,width:100,getValue:r=>r[id]}));
const state={...emptyPivot,row:'brand',column:'kind',value:'profit'};

test('modular pivot: sparse data, negative, zero, null, raw export, transpose and independent margins',()=>{
    const result=buildModularPivot(rows,columns,state);
    assert.deepEqual([...modularPivotValues(result,state)],[['A',10,-5,5],['B',0,20,20],['(Пусто)',undefined,0,0],['Итого',10,15,25]]);
    assert.deepEqual(modularPivotHeaders(result,state,'Бренд'),['Бренд','X','Y','Итого']);
    const noTotals={...state,showRowTotals:false,showColumnTotals:false};
    assert.deepEqual([...modularPivotValues(result,noTotals)],[['A',10,-5],['B',0,20],['(Пусто)',undefined,0]]);
    assert.deepEqual(modularPivotHeaders(result,noTotals,'Бренд'),['Бренд','X','Y']);
    const transposed=buildModularPivot(rows,columns,{...state,row:'kind',column:'brand'});
    assert.equal(transposed.totals.total,25);
    assert.equal(transposed.rows[0].values.get('string:B'),0);
    const sorted=sortModularPivot(result,{sortBy:'total',direction:'desc'});
    assert.deepEqual(sorted.rows.map(x=>x.label),['B','A','(Пусто)']);
    assert.equal(result.rows[0].label,'A');
    assert.deepEqual(sortModularPivot(result,{sortBy:'column:string:X',direction:'desc'}).rows.map(x=>x.label),['A','B','(Пусто)']);
    assert.equal(buildModularPivot([],columns,state).totals.total,undefined);
});

test('modular pivot: formula totals and nonadditive margins are evaluated on observations',()=>{
    const compiled=compileModularFormulas(columns,[{id:'margin',label:'Маржа',expression:'[profit]/[turnover]*100',totalExpression:'SUM([profit])/SUM([turnover])*100'}],[]);
    const effective=[...columns,...compiled.computed.map(c=>({...c,width:100}))];
    const cfg={...state,value:'margin',aggregate:'default'};
    const result=buildModularPivot(rows,effective,cfg);
    assert.equal(result.totals.total,25/240*100);
    assert.equal(result.rows[0].total,5/120*100);
    assert.equal(result.rows[2].total,null);
    assert.equal(buildModularPivot(rows,effective,{...cfg,aggregate:'avg'}).rows[0].total,-7.5);
    assert.equal(buildModularPivot(rows,columns,{...state,aggregate:'weightedAvg',weight:'turnover'}).totals.total,2500/240);
    const filtered=rows.filter(r=>r.brand==='A');
    assert.equal(buildModularPivot(filtered,effective,cfg).totals.total,5/120*100);
});

test('modular pivot: persisted config, bad dimensions, missing weights and cardinality guard',()=>{
    assert.deepEqual(readPivotState({...state,showRowTotals:false,sortBy:'total',direction:'desc'}),{...state,showRowTotals:false,sortBy:'total',direction:'desc'});
    assert.deepEqual(readPivotState({version:2,row:'brand'}),emptyPivot);
    assert.equal(readPivotState({version:1,aggregate:'bad'}).aggregate,'sum');
    assert.throws(()=>buildModularPivot(rows,columns,{...state,column:'brand'}),/разные/);
    assert.throws(()=>buildModularPivot(rows,columns,{...state,aggregate:'weightedAvg'}),/весов/);
    assert.throws(()=>buildModularPivot(rows,columns,state,{maxRows:1,maxColumns:100,maxCells:1000}),/Слишком много/);
    assert.throws(()=>buildModularPivot(rows,columns,state,{maxRows:100,maxColumns:1,maxCells:1000}),/Слишком много/);
    assert.throws(()=>buildModularPivot(rows,columns,state,{maxRows:100,maxColumns:100,maxCells:8}),/Слишком много/);
    assert.throws(()=>buildModularPivot(rows,columns,state,{maxRows:NaN,maxColumns:1,maxCells:1}),/лимиты/);
});

test('modular pivot: 100k observations with 1000 sparse buckets, no dense per-observation array',()=>{
    const large=Array.from({length:100000},(_,i)=>({brand:i%1000,kind:i%100,profit:1,turnover:2}));
    const data=buildModularPivot(large,columns,state);
    assert.equal(data.rows.length,1000);
    assert.equal(data.headers.length,100);
    assert.equal(data.rows.reduce((n,r)=>n+r.values.size,0),1000);
    assert.equal(data.totals.total,100000);
    assert.equal(data.rows[0].total,100);
});
