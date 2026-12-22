import test from 'node:test';
import assert from 'node:assert/strict';
import {compileFormulas,parseFormula,filterGroupedRoots,columnTotals,readGridState,readFormulaSchema,buildGridView,defaultGridState} from '../src/core.ts';
const rows=[
    {id:1,subject:'A',brand:'X',profit:30000,turnover:100000},
    {id:2,subject:'A',brand:'Y',profit:90000,turnover:900000},
    {id:3,subject:'B',brand:'X',profit:-1000,turnover:10000},
    {id:4,subject:'B',brand:'Y',profit:1000,turnover:10000},
];
const columns=['id','subject','brand','profit','turnover'].map(id=>({id,width:100,getValue:r=>r[id]}));
const ratio={id:'calc:1',label:'Маржа',expression:'[profit]/[turnover]*100',totalExpression:'SUM([profit])/SUM([turnover])*100'};
test('weighted total is not the sum or average of row percentages',()=>{
    const result=compileFormulas(columns,[ratio]);
    assert.equal(result.errors.size,0);
    const c=result.computed[0];
    assert.deepEqual(rows.slice(0,2).map(c.getValue),[30,10]);
    assert.equal(c.getTotal(rows.slice(0,2)),12);
    assert.equal(columnTotals(rows.slice(0,2),[{...c,width:100}]).get(c.id),12);
    const metric={...c,width:100,aggregate:c.getTotal};
    assert.equal(columnTotals(rows.slice(0,2),[metric],{},[...columns,metric]).get(c.id),12);
    assert.equal(columnTotals(rows.slice(0,2),[metric],{[c.id]:{aggregate:'avg'}}).get(c.id),20);
});
test('aggregate expressions, conditionals, percentile, population deviation and nulls',()=>{
    const observations=[{v:1},{v:2},{v:3},{v:4},{v:null}];
    const read=Object.assign(()=>null,{rows:observations.map(r=>id=>r[id])});
    const calc=s=>parseFormula(s,'total').evaluate(read);
    assert.equal(calc('SUM([v])'),10);
    assert.equal(calc('SUM([v]*2)'),20);
    assert.equal(calc('COUNT([v])'),4);
    assert.equal(calc('COUNTIF([v]>=3)'),2);
    assert.equal(calc('SUMIF([v];[v]>2)'),7);
    assert.equal(calc('SUMIF([v];[v]>10)'),0);
    assert.equal(calc('MEDIAN([v])'),2.5);
    assert.equal(calc('PERCENTILE([v];0,25)'),1.75);
    assert.equal(calc('PERCENTILE([v];1,1)'),null);
    assert.equal(calc('STDDEV([v])'),Math.sqrt(1.25));
    assert.equal(calc('AVG([v])'),2.5);
    assert.equal(calc('MIN([v])+MAX([v])'),5);
    assert.equal(calc('IF(COUNT([v])>0;SUM([v])/COUNT([v]);0)'),2.5);
    assert.equal(calc('SUM([missing])'),null);
    assert.throws(()=>parseFormula('[v]+1','total'),/внутри агрегатной/);
    assert.throws(()=>parseFormula('SUM(AVG([v]))','total'),/Вложенные/);
    assert.throws(()=>parseFormula('PERCENTILE([v];[v])','total'));
    assert.equal(parseFormula('SUM(1;2;3)').evaluate(()=>null),6);
});
test('total self reference, managed dependencies, schema persistence and invalid aggregate isolation',()=>{
    const self={...ratio,totalExpression:'AVG([calc:1])'};
    assert.equal(compileFormulas(columns,[self]).computed[0].getTotal(rows.slice(0,2)),20);
    const managed={id:'shared',label:'Shared',expression:'1',totalExpression:'SUM([calc:1])'};
    assert.match(compileFormulas(columns,[managed,ratio],new Set(['shared'])).errors.get('shared'),/Общая формула/);
    const broken=compileFormulas(columns,[{...ratio,totalExpression:'SUM([missing])'}]);
    assert.match(broken.errors.get(ratio.id),/Недоступна/);
    assert.equal(broken.computed[0].getValue(rows[0]),30);
    assert.equal(broken.computed[0].getTotal(rows),null);
    assert.equal(readFormulaSchema({version:1,columns:[ratio]}).columns[0].totalExpression,ratio.totalExpression);
    assert.equal(readGridState({formulas:[ratio]}).formulas[0].totalExpression,ratio.totalExpression);
});
const filter=(levelId,columnId,operator,value)=>({levelId,columnId,filter:{mode:'and',clauses:[{operator,value}]}});
test('HAVING is independent of expansion, preserves order, and recalculates parent after descendant filtering',()=>{
    const levels=columns.filter(c=>['subject','brand'].includes(c.id));
    const getValues=(members,_group,ids)=>columnTotals(members,columns.filter(c=>ids.includes(c.id)));
    assert.deepEqual(filterGroupedRoots(rows,levels,[filter('subject','profit','gt','50000')],getValues).map(r=>r.id),[1,2]);
    assert.deepEqual(filterGroupedRoots(rows,levels,[filter('brand','profit','gt','50000'),filter('subject','profit','gt','100000')],getValues),[]);
    assert.deepEqual(filterGroupedRoots(rows,levels,[filter('brand','profit','gt','50000'),filter('subject','profit','gt','80000')],getValues).map(r=>r.id),[2]);
    const v=buildGridView(rows,columns,{...defaultGridState(),filters:{profit:{mode:'and',clauses:[{operator:'lt',value:'50000'}]}}},undefined);
    assert.deepEqual(filterGroupedRoots(v.rows,levels,[filter('subject','profit','gt','50000')],getValues),[]);
    assert.deepEqual(readGridState({groupFilters:[filter('subject','profit','gt','50000')]}).groupFilters,[filter('subject','profit','gt','50000')]);
});
