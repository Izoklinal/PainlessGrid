import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveModules } from '../src/modular/registry.ts';
import { createGridSorter } from '../src/gridModel.ts';

test('modules: stable dependency order, explicit install, duplicate IDs and cycles', () => {
    const a = { id: 'a', requires: ['b'] }, b = { id: 'b' }, c = { id: 'c' };
    assert.deepEqual(resolveModules([a, c, b]), [b, a, c]);
    assert.throws(() => resolveModules([a]), /requires b/);
    assert.throws(() => resolveModules([a, a]), /duplicate/);
    assert.throws(() => resolveModules([a, { id: 'b', requires: ['a'] }]), /cyclic/);
    assert.deepEqual(resolveModules([]), []);
});
test('shared sorter: stable raw keys, null last, no mutation or repeated accessors', () => {
    const rows = Array.from({ length: 10000 }, (_, id) => ({ id, value: id % 7 === 0 ? null : id % 23 - 10 }));
    let reads = 0;
    const sorter = createGridSorter([{ column: { id: 'v', width: 80, getValue: (r: typeof rows[number]) => (reads++, r.value) }, direction: 'desc' }]);
    const sorted = sorter(rows);
    assert.equal(reads, rows.length);
    assert.equal(rows[1].id, 1);
    assert.equal(sorted[0].value, 12);
    assert.equal(sorted.at(-1)?.value, null);
    assert.ok(sorted.filter(r => r.value === 12).every((r, i, all) => i === 0 || all[i - 1].id < r.id));
});
