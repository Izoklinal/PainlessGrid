import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildMatrixChart,emptyChart,readChartState} from '../src/engine/modularChart.js';
import type {ChartMatrix} from '../src/engine/modularChart.js';
const values=[[0, -4],[null, 8],[5,'9']];
const matrix:ChartMatrix={rowCount:3,columnCount:2,rowLabel:i=>'R'+i,columnLabel:i=>'C'+i,rowKey:i=>String(i),columnKey:i=>String(i),value:(r,c)=>values[r][c]};
test('charts: raw zeros, negative, missing and numeric strings, transpose and visibility',()=>{
    const result=buildMatrixChart(matrix,emptyChart);
    assert.equal(result.numeric,4);assert.equal(result.min,-4);assert.equal(result.max,8);
    assert.deepEqual(result.series[0].points.map(p=>p.value),[0,null,5]);
    const hidden=buildMatrixChart(matrix,emptyChart,0,0,2,new Set([result.series[1].key]));
    assert.equal(hidden.min,0);assert.equal(hidden.max,5);
    const rows=buildMatrixChart(matrix,{...emptyChart,direction:'rows'});
    assert.deepEqual(rows.series[1].points.map(p=>p.value),[null,8]);
});
test('charts: lazy 100k rows, limited series and samples, exact window extrema',()=>{
    const big:ChartMatrix={...matrix,rowCount:100000,columnCount:40,value:(r,c)=>r+c};
    const r=buildMatrixChart(big,emptyChart,2);
    assert.equal(r.pages,4);assert.equal(r.series.length,12);assert.equal(r.numeric,1200000);
    assert.ok(r.series[0].points.length<=401);assert.equal(r.min,24);assert.equal(r.max,100034);
    const zoom=buildMatrixChart(big,emptyChart,3,200,209);
    assert.equal(zoom.series.length,4);assert.equal(zoom.series[0].points.length,10);
    assert.equal(zoom.min,236);assert.equal(zoom.max,248);
});
test('charts: saved config validates types and colors',()=>{
    const state=readChartState({version:1,source:'evil',type:'pie',valueIds:['price','price',1],colors:{ok:'#00ff00',bad:'url(abc)'}});
    assert.equal(state.source,'filtered');assert.equal(state.type,'line');assert.deepEqual(state.valueIds,['price']);assert.deepEqual(state.colors,{ok:'#00ff00'});
});
