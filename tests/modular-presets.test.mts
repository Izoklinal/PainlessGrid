import {test} from 'node:test';
import assert from 'node:assert/strict';
import { captureGridPreset, readGridPreset, readPresetCatalog, prepareGridPreset, applyGridPreset, presetLimits } from '../src/engine/modularPresets.js';
import type { PresetParticipant } from '../src/engine/modularPresets.js';
import { versionedPreset } from '../src/modular/presetContract.js';

test('presets: copies only declared snapshots, preserves zero/null/false and optional fields',()=>{
    const source={version:1,columns:[{id:'p',value:0,optional:undefined}],flag:false,missing:null};
    const preset=captureGridPreset([{id:'custom',adapter:versionedPreset(source,()=>source,()=>{})}],'p',' Example ');
    source.columns[0].value=42;
    assert.equal(preset.name,'Example');
    assert.deepEqual(preset.sections[0].data,{version:1,columns:[{id:'p',value:0}],flag:false,missing:null});
    assert.deepEqual(readGridPreset(JSON.stringify(preset)),preset);
});
test('presets: validates every installed section before commit, skip missing/read-only, no reset for omitted',()=>{
    let a=1,b=2,c=3;
    const pass=(id:string,v:number,set:(n:number)=>void):PresetParticipant=>({id,adapter:{version:1,snapshot:v,prepare:raw=>{if(typeof raw!=='number')throw new Error('not number');return ()=>set(raw);}}});
    const adapters=[pass('a',a,n=>a=n),pass('b',b,n=>b=n),pass('omitted',c,n=>c=n),{id:'readonly',adapter:{...pass('readonly',0,()=>assert.fail()).adapter,readOnly:true}}];
    const raw={version:1,id:'1',name:'test',sections:[{moduleId:'a',version:1,data:5},{moduleId:'b',version:1,data:'wrong'}]};
    assert.throws(()=>applyGridPreset(raw,adapters),/Раздел b/);assert.equal(a,1);assert.equal(b,2);
    assert.throws(()=>applyGridPreset({...raw,sections:[{moduleId:'a',version:2,data:5}]},adapters),/версия/);assert.equal(a,1);
    const prepared=prepareGridPreset({...raw,sections:[{moduleId:'a',version:1,data:0},{moduleId:'missing',version:4,data:null},{moduleId:'readonly',version:1,data:1}]},adapters);
    assert.equal(a,1);assert.deepEqual(prepared.commit(),{applied:['a'],skipped:[{moduleId:'missing',reason:'unavailable'},{moduleId:'readonly',reason:'readOnly'}]});
    assert.equal(a,0);assert.equal(b,2);assert.equal(c,3);
});
test('presets: untrusted JSON rejects invalid version, prototype keys, duplicate sections, nested/cyclic and oversized input',()=>{
    const raw={version:1,id:'1',name:'x',sections:[{moduleId:'a',version:1,data:0}]};
    assert.throws(()=>readGridPreset({...raw,version:2}));
    assert.throws(()=>readGridPreset({...raw,sections:[...raw.sections,...raw.sections]}));
    assert.throws(()=>readGridPreset(JSON.stringify(raw).replace('"data":0','"data":{"__proto__":{"bad":1}}')));
    assert.throws(()=>readGridPreset({...raw,sections:[{moduleId:'a',version:1,data:Infinity}]}));
    const circular:Record<string,unknown>={};circular.self=circular;
    assert.throws(()=>readGridPreset({...raw,sections:[{moduleId:'a',version:1,data:circular}]}));
    assert.throws(()=>readGridPreset(' '.repeat(presetLimits.file+1)));
    assert.throws(()=>readGridPreset({...raw,sections:[{moduleId:'a',version:1,data:new Map()}]}));
    assert.throws(()=>readGridPreset({...raw,sections:[{moduleId:'a',version:1,data:()=>0}]}));
    const deep=Array.from({length:40}).reduce<unknown>(value=>[value],null);
    assert.throws(()=>readGridPreset({...raw,sections:[{moduleId:'a',version:1,data:deep}]}));
});
test('presets: catalog copies, validates unique IDs and default reference',()=>{
    const p={version:1,id:'a',name:'A',sections:[]};
    const raw={version:1,defaultId:'a',presets:[p]};
    const catalog=readPresetCatalog(raw);p.name='changed';assert.equal(catalog.presets[0].name,'A');
    assert.throws(()=>readPresetCatalog({...raw,defaultId:'b'}));
    assert.throws(()=>readPresetCatalog({...raw,presets:[p,p]}));
    assert.deepEqual(readPresetCatalog(JSON.stringify(catalog)),catalog);
});
