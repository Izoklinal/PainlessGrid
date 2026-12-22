import assert from 'node:assert/strict';
import { buildRowModel, partitionPinnedRows } from '../src/model.ts';
import { defaultGridState, readGridState, pinGridRow, columnTotals } from '../src/gridModel.ts';
const rows = [{id:1,a:10,b:50},{id:'1',a:20,b:100},{id:3,a:30,b:300},{id:4,a:40,b:400}];
const layout = buildRowModel({rows,getRowId:r=>r.id,expandedIds:new Set(),rowHeight:r=>r.a});
const state = pinGridRow(pinGridRow(defaultGridState(),'number:3','top'),'string:1','bottom');
const {top,bottom,body,topHeight,bottomHeight} = partitionPinnedRows(layout,state.rowPins);
assert.deepEqual(top.map(r=>r.id),[3]);
assert.deepEqual(bottom.map(r=>r.id),['1']);
assert.deepEqual(body.positions.map(r=>r.id),[1,4]);
assert.equal(topHeight,30);assert.equal(bottomHeight,20);
assert.equal(body.totalHeight,50);
assert.deepEqual([...top,...body.positions,...bottom].map(p=>'kind' in p?-1:p.index),[0,1,2,3]);
assert.deepEqual(body.positions.map(p=>[p.start,p.end]),[[0,10],[10,50]]);
assert.deepEqual(readGridState(JSON.parse(JSON.stringify(state))).rowPins,state.rowPins);
assert.deepEqual(pinGridRow(state,'number:3',null).rowPins,{'string:1':'bottom'});
assert.deepEqual(readGridState({rowPins:{'number:1':'left','string:a':'top','bad':'top'}}).rowPins,{'string:a':'top'});
assert.equal(partitionPinnedRows(layout,{'number:999':'top'}).body,layout);
assert.deepEqual(columnTotals(rows,[{id:'a',width:100,getValue:r=>r.a,aggregate:(rs,ctx)=>
    100 * rs.reduce((sum,r)=>sum+Number(ctx.getValue(r)),0)/rs.reduce((sum,r)=>sum+Number(ctx.getValue(r,'b')),0)},
{id:'b',width:100,getValue:r=>r.b}]).get('a'),10000/850);
