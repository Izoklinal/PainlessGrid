import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectContributions} from '../src/modular/contributions.js';
import {readSettings} from '../src/modular/tableSettings.js';

test('contributions only use installed modules, preserve order and namespace IDs',()=>{
    const a={id:'a',items:[{id:'tab',label:'A'}]}, b={id:'b',items:[{id:'tab',label:'B'}]};
    assert.deepEqual(collectContributions([a,b],m=>m.items).map(i=>i.id),['a:tab','b:tab']);
    assert.deepEqual(collectContributions([b],m=>m.items),[{id:'b:tab',label:'B'}]);
    assert.deepEqual(collectContributions([a],()=>undefined),[]);
    assert.throws(()=>collectContributions([a],m=>[...m.items,...m.items]),/duplicate contribution/);
});
test('table settings accept only versioned, bounded, typed values',()=>{
    assert.deepEqual(readSettings(null),{version:1});
    assert.deepEqual(readSettings({version:2,rowNumbers:true}),{version:1});
    assert.deepEqual(readSettings({version:1,rowHeight:999,showHeader:false,stickyHeader:'yes',extra:42}),{version:1,rowHeight:160,showHeader:false});
    assert.deepEqual(readSettings({version:1,rowHeight:-1,rowNumbers:true}),{version:1,rowHeight:24,rowNumbers:true});
    assert.deepEqual(readSettings({version:1,rowHeight:NaN}),{version:1});
});
