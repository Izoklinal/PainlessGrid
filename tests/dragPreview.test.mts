import assert from 'node:assert/strict';
import { buildColumnModel } from '../src/model.ts';
import { columnAtPoint, columnPreviewOffsets, columnScreenLeft } from '../src/headerGestures.ts';
import { defaultGridState, moveColumn, applyColumns } from '../src/gridModel.ts';
import type { LayoutColumn } from '../src/model.ts';

const columns: LayoutColumn[] = [
    { id: 'a', width: 70 },
    { id: 'b', width: 120 },
    { id: 'c', width: 90 },
    { id: 'd', width: 80 },
];
const old = buildColumnModel(columns, 250);
function preview(source: string, target: string, after: boolean, viewport = 250, scroll = 0) {
    const next = applyColumns(columns, moveColumn(columns, defaultGridState(), source, target, after));
    return columnPreviewOffsets(buildColumnModel(columns, viewport), buildColumnModel(next, viewport), viewport, scroll);
}
assert.deepEqual([...preview('a', 'c', true)], [['a', 210], ['b', -70], ['c', -70]]);
assert.deepEqual([...preview('c', 'a', false)], [['a', 90], ['b', 90], ['c', -190]]);
assert.deepEqual([...preview('b', 'c', false)], []);
assert.deepEqual([...preview('a', 'c', true, 250, 50)], [...preview('a', 'c', true)]);
assert.equal(columnAtPoint(old, 69, 250, 0)?.position.column.id, 'a');
assert.equal(columnAtPoint(old, 70, 250, 0)?.position.column.id, 'b');
assert.equal(columnAtPoint(old, 129, 250, 0)?.after, false);
assert.equal(columnAtPoint(old, 130, 250, 0)?.after, true);
assert.equal(columnAtPoint(old, 50, 250, 100)?.position.column.id, 'b');
assert.equal(columnAtPoint(old, 251, 250, 0), undefined);

const pinned: LayoutColumn[] = [
    { id: 'number', width: 50, pin: 'left' },
    { id: 'pinned', width: 70, pin: 'left' },
    { id: 'a', width: 100 }, { id: 'b', width: 100 }, { id: 'c', width: 100 },
    { id: 'right', width: 60, pin: 'right' },
];
const p = buildColumnModel(pinned, 300);
assert.equal(columnAtPoint(p, 40, 300, 120)?.position.column.id, 'number');
assert.equal(columnAtPoint(p, 80, 300, 120)?.position.column.id, 'pinned');
assert.equal(columnAtPoint(p, 250, 300, 120)?.position.column.id, 'right');
assert.equal(columnAtPoint(p, 120, 300, 120)?.position.column.id, 'b');
const data = pinned.slice(1);
const reorder = applyColumns(data, moveColumn(data, defaultGridState(), 'b', 'pinned', false));
const next = buildColumnModel([pinned[0], ...reorder], 300);
const shifts = columnPreviewOffsets(p, next, 300, 120);
for (const position of p.positions) {
    const actual = next.positions.find(v => v.column.id === position.column.id)!;
    assert.equal(columnScreenLeft(position, 300, 120) + (shifts.get(position.column.id) ?? 0), columnScreenLeft(actual, 300, 120));
}
assert.equal(shifts.has('number'), false);
console.log('drag preview: variable column widths, no-op, scrolling, pinned hit testing and cross-zone geometry passed');
// A sticky right column must not jump to the viewport edge if the table is narrower.
const short = buildColumnModel([{ id: 'a', width: 70 }, { id: 'r', width: 60, pin: 'right' }], 300);
assert.equal(columnAtPoint(short, 90, 300, 0)?.position.column.id, 'r');
assert.equal(columnAtPoint(short, 290, 300, 0), undefined);
