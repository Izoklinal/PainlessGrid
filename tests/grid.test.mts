import assert from 'node:assert/strict';
import {
    defaultGridState, readGridState, applyColumns, moveColumn, buildGridView,
    allFilteredRows, matchesFilter, selectionStats, selectionTsv,
} from '../src/gridModel.ts';
import type { DataColumn, GridState } from '../src/gridModel.ts';
type Row = { id: string; brand: string; price: number; children?: Row[] };
const roots: Row[] = [
    { id: 'a', brand: 'A', price: 20, children: [{ id: 'a1', brand: 'B', price: 90 }, { id: 'a2', brand: 'C', price: 2 }] },
    { id: 'b', brand: 'B', price: 35, children: [{ id: 'b1', brand: 'B', price: 10 }] },
    { id: 'c', brand: 'B', price: 80 },
    { id: 'd', brand: 'A', price: 10 },
];
const columns: DataColumn<Row>[] = [
    { id: 'id', width: 100, pin: 'left', getValue: row => row.id },
    { id: 'brand', width: 100, getValue: row => row.brand },
    { id: 'price', width: 100, getValue: row => row.price },
];
const state: GridState = {
    ...defaultGridState(),
    filters: {
        brand: { mode: 'or', clauses: [{ operator: 'equals', value: 'B' }, { operator: 'equals', value: 'C' }] },
        price: { mode: 'and', clauses: [{ operator: 'gte', value: '30' }, { operator: 'lt', value: '100' }] },
    },
    sort: [{ columnId: 'brand', direction: 'asc' }, { columnId: 'price', direction: 'desc' }],
};
let view = buildGridView(roots, columns, state, row => row.children);
assert.deepEqual(view.rows.map(r => r.id), ['a', 'c', 'b']);
assert.equal(view.isMatch(roots[0]), false);
assert.deepEqual(view.getChildren(roots[0])?.map(r => r.id), ['a1']);
assert.equal(view.getChildren(roots[1]), undefined);
assert.deepEqual([...allFilteredRows(view.rows, view.getChildren, view.isMatch)].map(r => r.id), ['a1', 'c', 'b']);
assert.equal(matchesFilter(20,{mode:'and',clauses:[{operator:'between',value:'30',second:'10'}]}),true);
assert.equal(matchesFilter('ABC',{mode:'or',clauses:[{operator:'in',value:'def\nabc'}]}),true);
assert.equal(matchesFilter(null,{mode:'and',clauses:[{operator:'empty',value:''}]}),true);
assert.equal(matchesFilter('a',{mode:'and',clauses:[{operator:'contains',value:''}]}),true);
assert.equal(matchesFilter(2,{mode:'and',clauses:[{operator:'gt',value:'10'}]}),false);
const moved = moveColumn(columns, defaultGridState(), 'price', 'id');
assert.deepEqual(applyColumns(columns, moved).map(c=>[c.id,c.pin]), [['price','left'],['id','left'],['brand',undefined]]);
const changed = applyColumns(columns, {...moved, columns: {...moved.columns, brand:{hidden:true, group:'Товары'},id:{width:230,pin:null}}});
assert.deepEqual(changed.map(c => c.id), ['price', 'id', 'brand']);
assert.equal(changed[1].width,230);
assert.equal(changed[2].hidden,true);
assert.equal(changed[2].group,'Товары');
const invalid = readGridState({ order:['a','a',123], columns: { id:{width:-100,pin:'invalid',color:'url(x)'} }, sort:[{columnId:'id',direction:'desc'},{columnId:'id',direction:'asc'}], rowHeight:500 });
assert.deepEqual(invalid.order,['a']);
assert.equal(invalid.columns.id.width,48);
assert.equal(invalid.columns.id.pin,undefined);
assert.equal(invalid.columns.id.color,undefined);
assert.equal(invalid.sort.length,1);
assert.equal(invalid.rowHeight,240);
const selection = { anchor:{row:1,column:2}, focus:{row:0,column:1} };
assert.deepEqual(selectionStats(roots,columns,selection),{ count:4, nonEmpty:4, numbers:2, sum:55, average:27.5, min:20,max:35 });
assert.equal(selectionTsv(roots,columns,selection),'A\t20\r\nB\t35');
console.log('grid: filters, hierarchy, multi-sort, settings, selection and clipboard passed');
