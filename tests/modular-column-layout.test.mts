import type { GridLayoutColumn } from '../src/gridModel.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyColumnLayout, emptyColumnLayout, moveLayoutColumn, patchColumnLayout, readColumnLayout } from '../src/engine/columnLayout.js';
const columns: GridLayoutColumn[] = [{id:'a',width:100,hideable:false}, {id:'b',width:100}, {id:'c',width:110,pin:'right' as const,resizable:false}];
test('layout: stable IDs, pin regions and width override', () => {
    let state = moveLayoutColumn(columns,emptyColumnLayout,'b','c',true);
    state = patchColumnLayout(state,['b'],{width:180});
    const result = applyColumnLayout(columns,state);
    assert.deepEqual(result.map(c=>c.id),['a','c','b']);
    assert.equal(result[2].pin,'right');
    assert.equal(result[2].width,180);
    assert.equal(result[2].grow,0);
    assert.equal(columns[1].width,100);
});
test('layout: protected columns, invalid data and prototype-safe IDs', () => {
    const state = readColumnLayout({version:1,order:['c','c',4,'__proto__'],overrides:[{id:'a',hidden:true},{id:'c',width:1000,pin:null},{id:'__proto__',pin:'left',width:-9,hidden:'yes'},{id:'b',pin:'bad',width:Infinity}]})!;
    assert.deepEqual(state.order,['c','__proto__']);
    const result = applyColumnLayout([...columns,{id:'__proto__',width:100}],state);
    assert.equal(result[0].id,'__proto__');
    assert.equal(result[0].width,48);
    assert.equal(result.find(c=>c.id==='a')!.hidden,undefined);
    assert.equal(result.find(c=>c.id==='c')!.width,110);
    assert.equal(result.find(c=>c.id==='c')!.pin,undefined);
    assert.equal(readColumnLayout({version:2,order:[],overrides:[]}),null);
});
test('layout: last visible fallback, new columns, absent IDs retained and reset', () => {
    const raw: GridLayoutColumn[] = [{id:'a',width:100},{id:'b',width:100}];
    const state = patchColumnLayout({version:1,order:['b','future','a'],overrides:[]},['a','b'],{hidden:true});
    assert.equal(applyColumnLayout(raw,state).filter(c=>!c.hidden).length,1);
    const next = moveLayoutColumn(raw,state,'a','b',false);
    assert.ok(next.order.includes('future'));
    assert.equal(applyColumnLayout([...raw,{id:'new',width:100}],next).find(c=>c.id==='new')!.hidden,undefined);
    assert.deepEqual(applyColumnLayout(raw,emptyColumnLayout),raw);
});
