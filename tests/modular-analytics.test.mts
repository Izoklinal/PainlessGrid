import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyAnalytics,readAnalyticsState} from '../src/engine/modularAnalytics.js';
test('analytics state persists independently and validates malformed fields',()=>{
    const s=readAnalyticsState({...emptyAnalytics,showTotals:true,groupBy:['a','a','b'],collapsed:true,exceptions:['x'],groupTotalOverrides:[{id:'x',enabled:true}],aggregates:[{columnId:'p',aggregate:'weightedAvg',weightColumnId:'q'}]});
    assert.deepEqual(s.groupBy,['a','b']);
    assert.deepEqual(readAnalyticsState(JSON.parse(JSON.stringify(s))),s);
    assert.deepEqual(readAnalyticsState({version:2,showTotals:true}),emptyAnalytics);
    assert.deepEqual(readAnalyticsState({version:1,groupBy:[null,'a',5],groupTotalOverrides:[null,{id:'x',enabled:2}],aggregates:[null,{columnId:'__proto__',aggregate:'constructor'}]}),{...emptyAnalytics,groupBy:['a']});
    assert.deepEqual(emptyAnalytics.groupBy,[]);
});
