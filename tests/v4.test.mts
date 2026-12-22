import assert from 'node:assert/strict';
import {
    applyColumns, buildGridView, columnTotals, columnSelection, defaultGridState, parsePreset,
    presetFile, readGridState, rowSelection, totalRows, selectionTsv,
} from '../src/gridModel.ts';
import type { DataColumn } from '../src/gridModel.ts';

type Row = { id: number; value: number; name: string; kids?: Row[] };
const rows: Row[] = [
    { id: 1, value: 10, name: 'one', kids: [{ id: 11, value: 3, name: 'child' }] },
    { id: 2, value: -2, name: 'two' },
];
const columns: DataColumn<Row>[] = [
    { id: 'id', width: 100, getValue: row => row.id, aggregate: false, category: 'Card' },
    { id: 'value', width: 100, getValue: row => row.value, category: 'Orders' },
    { id: 'name', width: 100, getValue: row => row.name, category: 'Card' },
];
const all = defaultGridState();
const view = buildGridView(rows, columns, all, row => row.kids);
assert.equal(columnTotals(totalRows(view.rows, view.getChildren, view.isMatch), columns).get('value'), 8);
assert.equal(columnTotals(totalRows(view.rows, view.getChildren, view.isMatch, 'all'), columns).get('value'), 11);
assert.equal(columnTotals(totalRows(view.rows, view.getChildren, view.isMatch, 'leaves'), columns).get('value'), 1);
assert.equal(columnTotals(rows, columns).has('id'), false);
assert.equal(columnTotals(rows, columns).has('name'), false);
assert.equal(columnTotals(rows, [{ ...columns[1], aggregate: rr => rr.length }]).get('value'), 2);
assert.equal(applyColumns(columns, all)[1].category, 'Orders');
const state = readGridState({
    ...all, showRowNumbers: true, showTotals: true,
    filters: { value: { mode: 'or', clauses: Array.from({ length: 100 }, (_, i) => ({ operator: 'equals', value: String(i) })) } },
});
assert.equal(state.filters.value.clauses.length, 100);
assert.equal(state.showRowNumbers, true);
assert.equal(state.showTotals, true);
const loaded = parsePreset(JSON.parse(JSON.stringify(presetFile({ name: 'Report', state }))));
assert.deepEqual(loaded, { name: 'Report', state });
assert.throws(() => parsePreset({ name: 'Bad', state: {} }));
assert.equal(readGridState({}).showRowNumbers, false);
assert.equal(readGridState({}).showTotals, false);
const filtered = buildGridView(rows, columns, readGridState({ ...all, filters: { value: { mode: 'and', clauses: [{ operator: 'gt', value: '5' }] } } }), row => row.kids);
assert.equal(columnTotals(totalRows(filtered.rows, filtered.getChildren, filtered.isMatch), columns).get('value'), 10);
const rs = rowSelection(1, rows.length, columns.length);
assert.equal(selectionTsv(rows, columns, rs), '2\t-2\ttwo');
const cs = columnSelection(1, rows.length, columns.length);
assert.equal(selectionTsv(rows, columns, cs), '10\r\n-2');
assert.equal(rowSelection(2, 2, 3), null);
assert.equal(columnSelection(0, 0, 3), null);
console.log('v4: 100 filter clauses, presets, categories, total scopes and full-row/column selection passed');
