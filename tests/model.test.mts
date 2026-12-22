import assert from 'node:assert/strict';
import {
    buildColumnModel, buildRowModel, getWindow,
} from '../src/model.ts';
import type { RowId } from '../src/model.ts';

type Row = { id: string; children?: Row[]; height: number };
const rows: Row[] = Array.from({ length: 5000 }, (_, i) => ({
    id: 'r' + i,
    height: i % 2 ? 48 : 64,
    children: [
        { id: 'r' + i + '-a', height: 36, children: [{ id: 'r' + i + '-aa', height: 52 }] },
        { id: 'r' + i + '-b', height: 80 },
    ],
}));
const expandedIds = new Set<RowId>();
for (let i = 0; i < rows.length; i += 13) {
    expandedIds.add('r' + i);
    expandedIds.add('r' + i + '-a');
}
const rowModel = buildRowModel({
    rows,
    getRowId: row => row.id,
    getChildren: row => row.children,
    canExpand: row => Boolean(row.children?.length),
    expandedIds,
    rowHeight: row => row.height,
});
assert.equal(rowModel.positions.length, 5000 + 3 * Math.ceil(5000 / 13));
assert.equal(rowModel.positions.filter(p => p.isLastInGroup).length, 5000);
assert.deepEqual(rowModel.positions.slice(0, 4).map(p => [p.id, p.depth, p.isLastInGroup]), [
    ['r0', 0, false], ['r0-a', 1, false], ['r0-aa', 2, false], ['r0-b', 1, true],
]);
assert.equal(rowModel.positions.at(-1)?.end, rowModel.totalHeight);

function testWindows(
    positions: {start: number; end: number}[],
    firstPixel: number,
    finalPixel: number,
    stride: number,
    viewport: number,
    overscan: number,
) {
    let max = 0;
    for (let at = firstPixel; at < finalPixel; at += stride) {
        const window = getWindow(positions, at, viewport, overscan);
        const first = positions.findIndex(p => p.end > at);
        let last = -1;
        for (let i = positions.length - 1; i >= 0; i--) {
            if (positions[i].start < at + viewport) { last = i; break; }
        }
        assert.ok(window.start <= first, 'window misses first visible item');
        assert.ok(window.end > last, 'window misses last visible item');
        assert.equal(window.start, Math.max(0, first - overscan));
        assert.equal(window.end, Math.min(positions.length, last + 1 + overscan));
        max = Math.max(max, window.end - window.start);
    }
    return max;
}

const maxRows = testWindows(rowModel.positions, 0, rowModel.totalHeight, 139, 900, 4);
assert.ok(maxRows < 40);
const empty = buildRowModel({ rows: [], getRowId: (row: Row) => row.id, expandedIds: new Set(), rowHeight: 40 });
assert.equal(empty.totalHeight, 0);
assert.deepEqual(getWindow([], 0, 900, 4), { start: 0, end: 0 });
assert.deepEqual(getWindow(rowModel.positions, 123, 900, 4, false), { start: 0, end: rowModel.positions.length });
assert.throws(() => buildRowModel({ rows: [rows[0], rows[0]], getRowId: row => row.id, expandedIds: new Set(), rowHeight: 64 }), /duplicate row id/);

const columns = [
    { id: 'article', width: 125, pin: 'left' as const },
    { id: 'type', width: 100, pin: 'left' as const },
    { id: 'sum', width: 115, pin: 'left' as const, hidden: true },
    ...Array.from({ length: 366 }, (_, i) => ({ id: 'day' + i, width: 96 + i % 5 * 24, grow: 1 })),
    { id: 'action', width: 112, pin: 'right' as const },
];
const model = buildColumnModel(columns, 1400);
assert.equal(model.positions.length, 369);
assert.equal(model.leftWidth, 225);
assert.equal(model.rightWidth, 112);
assert.equal(model.left[1].offset, 125);
assert.equal(model.right[0].offset, 0);
assert.equal(model.positions.at(-1)?.end, model.totalWidth);
assert.equal(model.left[1].edge, true);
const maxDates = testWindows(model.middle, model.leftWidth, model.middle.at(-1)!.end, 101, 1400 - model.leftWidth - model.rightWidth, 2);
assert.ok(maxDates < 20);

for (const viewport of [0, 100, 200, 320, 500, 1400, 3000]) {
    const m = buildColumnModel(columns, viewport);
    assert.deepEqual(m.positions.map(p => p.column.id), model.positions.map(p => p.column.id));
    if (viewport > 0) assert.ok(m.leftWidth + m.rightWidth <= Math.max(0, viewport - 80));
    assert.equal(m.positions.reduce((sum, p) => sum + p.width, 0), m.totalWidth);
}
const onlyTwo = buildColumnModel([
    { id: 'id', width: 100, pin: 'left' },
    { id: 'x', width: 120, grow: 1 },
    { id: 'y', width: 120, grow: 2 },
], 1001);
assert.equal(onlyTwo.totalWidth, 1001);
assert.equal(onlyTwo.leftWidth, 100);
assert.equal(onlyTwo.middle[0].width, 340);
assert.equal(onlyTwo.middle[1].width, 561);
assert.throws(() => buildColumnModel([{ id: 'x', width: 120 }, { id: 'x', width: 20 }], 400), /duplicate column id/);
console.log({ passed: true, roots: rows.length, flattenedRows: rowModel.positions.length, logicalDates: 366, maxRenderedRows: maxRows, maxRenderedDates: maxDates });
