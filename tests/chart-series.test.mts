import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChartSeries } from '../src/engine/chart.ts';
const rows=[{name:'A',x:10,y:-5},{name:'B',x:20,y:null}];
const cols=[
    {id:'name',label:'Name',width:100,getValue:r=>r.name},
    {id:'x',label:'X',width:100,getValue:r=>r.x},
    {id:'y',label:'Y',width:100,getValue:r=>r.y},
];
const selection={anchor:{row:0,column:1},focus:{row:1,column:2}};
test('comparison series preserve missing values, orientation and numeric statistics',()=>{
    const result=buildChartSeries(rows,cols,selection,true,[0,1],'name');
    assert.deepEqual(result.series.map(s=>s.points.map(p=>p.value)),[[10,-5],[20,null]]);
    assert.equal(result.series[0].label,'A · 1');
    assert.equal(result.sum,25);assert.equal(result.numeric,3);
    assert.equal(result.min,-5);assert.equal(result.max,20);
    const transposed=buildChartSeries(rows,cols,selection,false,[1,2],'name');
    assert.deepEqual(transposed.series.map(s=>s.points.map(p=>p.value)),[[10,20],[-5,null]]);
    assert.equal(transposed.series[0].label,'X');
    assert.equal(buildChartSeries(rows,cols,selection,false,[2],'name').numeric,1);
});
test('chart samples long ranges but statistics include every value',()=>{
    const long=Array.from({length:1001},(_,i)=>({x:i===500?5000:i}));
    const result=buildChartSeries(long,[{id:'x',label:'X',width:100,getValue:r=>r.x}],
        {anchor:{row:0,column:0},focus:{row:1000,column:0}},false,[0],'');
    assert.ok(result.series[0].points.length<=401);
    assert.equal(result.series[0].points.at(-1)?.index,1000);
    assert.equal(result.max,5000);
    assert.equal(result.numeric,1001);
    assert.equal(result.sum,505000);
});
