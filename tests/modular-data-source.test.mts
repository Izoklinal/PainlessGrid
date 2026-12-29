import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDataSourceQuery,lastDataSourceOffset,validateDataSourcePage } from '../src/engine/modularSource.js';
const cols=[{id:'a',getValue:(x:number)=>x},{id:'b',getValue:(x:number)=>x,filterable:false,sortable:false}];
test('remote query ignores stale/disabled columns and advanced replaces quick filters',()=>{
    const sort=[{columnId:'b',direction:'asc' as const},{columnId:'a',direction:'desc' as const}];
    const quick=new Map([['b','x'],['a','4'],['missing','x']]);
    assert.deepEqual(buildDataSourceQuery(cols,sort,quick,null),{sort:[sort[1]],quickFilters:[{columnId:'a',value:'4'}],advancedFilters:null});
    const advanced={version:1 as const,search:' x ',filters:[{columnId:'a',mode:'or' as const,clauses:[],selectedKeys:[]}]};
    assert.deepEqual(buildDataSourceQuery(cols,sort,quick,advanced),{sort:[sort[1]],quickFilters:[],advancedFilters:{...advanced,search:'x'}});
});
test('remote page validates completeness, zero and shrinking totals',()=>{
    const q={offset:10,limit:10,sort:[],quickFilters:[],advancedFilters:null};
    assert.equal(validateDataSourcePage({rows:[1,2],total:12},q).total,12);
    assert.deepEqual(validateDataSourcePage({rows:[],total:2},q).rows,[]);
    assert.throws(()=>validateDataSourcePage({rows:[1],total:12},q));
    assert.throws(()=>validateDataSourcePage({rows:[],total:-1},q));
    assert.equal(lastDataSourceOffset(0,10),0);
    assert.equal(lastDataSourceOffset(20,10),10);
    assert.equal(lastDataSourceOffset(21,10),20);
});
