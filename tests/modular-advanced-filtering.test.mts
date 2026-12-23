import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileAdvancedClause,defaultAdvancedFilter,emptyAdvancedFilters,filterAdvancedRows,getAdvancedFacets,readAdvancedFilters,replaceAdvancedFilter,validAdvancedClause} from '../src/engine/advancedFiltering.js';
import type {AdvancedFilterClause,AdvancedFilterState} from '../src/engine/advancedFiltering.js';
import {valueKey} from '../src/engine/filtering.js';
test('typed clauses handle zero, negative, decimal comma, invalid, text and UTC dates',()=>{
    const match=(type:AdvancedFilterClause['type'],operator:AdvancedFilterClause['operator'],value:string,second?:string)=>compileAdvancedClause({type,operator,value,...(second===undefined?{}:{second})});
    assert.equal(match('number','equals','0')(0),true);
    assert.equal(match('number','equals','0')(null),false);
    assert.equal(match('number','equals','0')(false),false);
    assert.equal(match('number','between','2,5','-1')(-0.2),true);
    assert.equal(match('number','gt','-1')('0'),true);
    assert.equal(match('number','gt','bad')(100),false);
    assert.equal(match('number','equals','0x10')(16),false);
    assert.equal(match('text','in',' beta;ALPHA\nother')('Alpha'),true);
    assert.equal(match('text','notContains','a')('Beta'),false);
    assert.equal(match('text','endsWith','TA')('Beta'),true);
    assert.equal(match('text','notEquals','a')(undefined),false);
    assert.equal(match('text','empty','')(new Date(NaN)),true);
    assert.equal(match('text','notEmpty','')(false),true);
    assert.equal(match('date','equals','2026-01-02')(new Date('2026-01-01T22:00:00-03:00')),true);
    assert.equal(match('date','between','2026-01-01','2026-01-31')('2026-01-31'),true);
    assert.equal(match('date','equals','2026-02-31')('2026-03-03'),false);
    assert.equal(validAdvancedClause({type:'date',operator:'equals',value:'01.01.2026'}),false);
});
const rows=[{id:0,brand:'Alpha',price:0},{id:1,brand:'Beta',price:10},{id:2,brand:'Alpha',price:20},{id:3,brand:'Gamma',price:-5}];
const cols=[{id:'brand',getValue:(r:typeof rows[number])=>r.brand},{id:'price',getValue:r=>r.price},{id:'id',getValue:r=>r.id,filterable:false}];
test('filters compose, search spans columns, facets omit own filter and preserve selected values',()=>{
    const state:AdvancedFilterState={version:1,search:'',filters:[
        {columnId:'brand',mode:'or',clauses:[{type:'text',operator:'equals',value:'Alpha'},{type:'text',operator:'equals',value:'Beta'}],selectedKeys:['string:Alpha','string:Gamma']},
        {columnId:'price',mode:'and',clauses:[{type:'number',operator:'gte',value:'0'},{type:'number',operator:'lte',value:'10'}]},
    ]};
    assert.deepEqual(filterAdvancedRows(rows,cols,state).map(r=>r.id),[0]);
    assert.deepEqual(getAdvancedFacets('brand',rows,cols,state).map(v=>[v.label,v.count]),[['Alpha',1],['Beta',1],['Gamma',0]]);
    assert.deepEqual(filterAdvancedRows(rows,cols,{...emptyAdvancedFilters,search:'alpha 20'}).map(r=>r.id),[2]);
    assert.deepEqual(filterAdvancedRows(rows,cols,{...emptyAdvancedFilters,search:'3'}),[]);
    assert.equal(filterAdvancedRows(rows,cols,emptyAdvancedFilters),rows);
    assert.deepEqual(filterAdvancedRows(rows,cols,replaceAdvancedFilter(emptyAdvancedFilters,{...defaultAdvancedFilter('brand'),selectedKeys:[]})),[]);
    const kinds=[0,'0',false,null,''];
    const facets=getAdvancedFacets('x',kinds,[{id:'x',getValue:r=>r}],emptyAdvancedFilters);
    assert.equal(facets.length,4);
    assert.equal(facets.find(f=>f.key===valueKey(null))?.count,2);
});
test('state roundtrip is strict, supports 100 clauses, no mutations or inherited keys',()=>{
    const filter={...defaultAdvancedFilter('__proto__'),clauses:Array.from({length:100},()=>({type:'number' as const,operator:'gte' as const,value:'0'}))};
    const state=replaceAdvancedFilter(emptyAdvancedFilters,filter);
    assert.deepEqual(readAdvancedFilters(JSON.parse(JSON.stringify(state))),state);
    assert.equal(emptyAdvancedFilters.filters.length,0);
    assert.throws(()=>readAdvancedFilters({...state,version:0}));
    assert.throws(()=>readAdvancedFilters({...state,filters:[filter,filter]}));
    assert.throws(()=>readAdvancedFilters({...state,filters:[{...filter,clauses:[{type:'number',operator:'contains',value:'0'}]}]}));
    assert.throws(()=>readAdvancedFilters({...state,filters:[{...filter,selectedKeys:['number:0',1]}]}));
});
test('100k rows: compiled predicates, bounded accessor calls, exact facets',()=>{
    const data=Array.from({length:100000},(_,i)=>({id:i,group:i%10,price:i-50000}));
    let reads=0;
    const columns=[{id:'group',getValue:(r:typeof data[number])=>{reads++;return r.group;}},{id:'price',getValue:(r:typeof data[number])=>{reads++;return r.price;}}];
    const state:AdvancedFilterState={version:1,search:'',filters:[{columnId:'price',mode:'and',clauses:[{type:'number',operator:'gte',value:'0'}]}]};
    assert.equal(filterAdvancedRows(data,columns,state).length,50000);
    assert.equal(reads,100000);
    reads=0;
    const values=getAdvancedFacets('group',data,columns,state);
    assert.equal(values.length,10);
    assert.ok(values.every(v=>v.count===5000));
    assert.equal(reads,150000);
});
test('quick search intersects with typed conditions and selected values, and survives roundtrip',()=>{
    const price={...defaultAdvancedFilter('price'),quick:' 0 ',clauses:[{type:'number' as const,operator:'gte' as const,value:'10'}],selectedKeys:['number:10','number:-5']};
    const state=replaceAdvancedFilter(emptyAdvancedFilters,price);
    assert.deepEqual(filterAdvancedRows(rows,cols,state).map(r=>r.id),[1]);
    assert.deepEqual(readAdvancedFilters(JSON.parse(JSON.stringify(state))),state);
    assert.deepEqual(filterAdvancedRows(rows,cols,replaceAdvancedFilter(state,{...price,quick:'2'})),[]);
    assert.deepEqual(filterAdvancedRows(rows,cols,replaceAdvancedFilter(state,{...price,quick:''})).map(r=>r.id),[1]);
    assert.deepEqual(filterAdvancedRows(rows,cols,replaceAdvancedFilter(emptyAdvancedFilters,{...defaultAdvancedFilter('brand'),quick:'ALP'})).map(r=>r.id),[0,2]);
    assert.deepEqual(getAdvancedFacets('price',rows,cols,state).map(v=>v.count),[1,1,1,1]);
    assert.throws(()=>readAdvancedFilters({...state,filters:[{...price,quick:0}]}));
    assert.deepEqual(replaceAdvancedFilter(emptyAdvancedFilters,{...defaultAdvancedFilter('price'),quick:''}),emptyAdvancedFilters);
});
