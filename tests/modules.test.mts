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

test('module alternatives, optional integrations and UI hosts are distinct',()=>{
    const a={id:'a',requiresAny:['b','c'],optional:['missing']},b={id:'b'},c={id:'c'};
    assert.deepEqual(resolveModules([a,c]),[c,a]);
    assert.deepEqual(resolveModules([a,c,b]),[b,a,c]);
    assert.throws(()=>resolveModules([a]),/requires at least one of: b, c/);
    // A UI host does not change processing order or impose an ordering cycle.
    const host={id:'settings',requiresUI:['context-menu']},menu={id:'context-menu',requiresUI:['settings']},feature={id:'analytics',requiresUI:['settings','context-menu']};
    assert.deepEqual(resolveModules([feature,host,menu]),[feature,host,menu]);
    assert.throws(()=>resolveModules([host]),/requires a UI host: context-menu/);
    assert.throws(()=>resolveModules([feature]),/requires a UI host: settings or context-menu/);
    assert.deepEqual(resolveModules([{...feature,headless:true}]).map(m=>m.id),['analytics']);
    assert.throws(()=>resolveModules([{...feature,headless:true,requires:['engine']}]),/requires engine/);
    assert.throws(()=>resolveModules([{...feature,headless:true,requiresAny:['engine']}]),/requires at least one/);
    assert.deepEqual(resolveModules([{id:'one',optional:['two']},{id:'two',optional:['one']}]).map(m=>m.id),['one','two']);
});

test('one-sided conflicts, self references, alternative cycle fallback and no implicit imports',()=>{
    const a={id:'a',requiresAny:['b','c']},b={id:'b',requires:['a']},c={id:'c'};
    assert.deepEqual(resolveModules([a,b,c]),[c,a,b]);
    assert.throws(()=>resolveModules([a,b]),/cyclic/);
    assert.throws(()=>resolveModules([{id:'self',requires:['self']}]),/cyclic/);
    const x={id:'x',conflicts:['y']},y={id:'y'};
    for(const modules of [[x,y],[y,x]])assert.throws(()=>resolveModules(modules),/x conflicts with y/);
    assert.throws(()=>resolveModules([{id:'x',headless:true,conflicts:['x']}]),/conflicts/);
});
