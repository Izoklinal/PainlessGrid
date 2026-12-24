import type { PresetAdapter } from '../modular/presetContract.js';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key:string]:JsonValue };
export interface PresetSection { moduleId:string; version:number; data:JsonValue }
export interface GridPreset { version:1; id:string; name:string; sections:PresetSection[] }
export interface PresetCatalog { version:1; defaultId:string|null; presets:GridPreset[] }
export interface PresetApplyResult { applied:string[]; skipped:{moduleId:string;reason:'unavailable'|'readOnly'}[] }
export interface PresetParticipant { id:string; adapter:PresetAdapter }
export const emptyPresetCatalog:PresetCatalog={version:1,defaultId:null,presets:[]};
export const presetLimits=Object.freeze({file:1_000_000,catalog:4_000_000,maxPresets:100,maxSections:128,maxDepth:32,maxNodes:200_000});
const error=(message:string):never=>{throw new Error(message);};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const validToken=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=200;
const bytes=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
const validVersion=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0;

/** Reject executable/non-JSON values, hostile keys, deep/cyclic objects and oversized payloads.
 * Optional undefined object fields are omitted on trusted capture only. */
function copyJson(raw:unknown,limit:number,allowUndefined=false):JsonValue {
    let chars=0,nodes=0;
    function visit(v:unknown,depth:number):JsonValue {
        if(++nodes>presetLimits.maxNodes||depth>presetLimits.maxDepth||chars>limit)return error('Конфигурация слишком большая или вложенная.');
        if(v===null||typeof v==='boolean')return v;
        if(typeof v==='number'&&Number.isFinite(v))return v;
        if(typeof v==='string'){chars+=v.length;if(chars>limit)return error('Конфигурация слишком большая.');return v;}
        if(Array.isArray(v)){if(v.length>presetLimits.maxNodes)return error('Конфигурация слишком большая.');return Array.from(v,x=>visit(x,depth+1));}
        if(!object(v))return error('Конфигурация должна содержать только JSON-данные.');
        const pairs:[string,JsonValue][]=[];
        for(const [key,value] of Object.entries(v)){
            if(key==='__proto__'||key==='prototype'||key==='constructor')return error('Недопустимый ключ конфигурации.');
            chars+=key.length;
            if(allowUndefined&&value===undefined)continue;
            pairs.push([key,visit(value,depth+1)]);
        }
        return Object.fromEntries(pairs);
    }
    const result=visit(raw,0);
    if(bytes(result)>limit)return error('Конфигурация слишком большая.');
    return result;
}
function decode(raw:unknown,limit:number):unknown {
    if(typeof raw==='string'){
        if(raw.length>limit)return error('Файл конфигурации слишком большой.');
        return copyJson(JSON.parse(raw),limit);
    }
    return copyJson(raw,limit);
}
function parsePreset(raw:unknown):GridPreset {
    if(!object(raw)||raw.version!==1||!validToken(raw.id)||!validToken(raw.name)||!Array.isArray(raw.sections)||raw.sections.length>presetLimits.maxSections)
        return error('Некорректный пресет или неподдерживаемая версия.');
    const ids=new Set<string>();
    const sections=raw.sections.map((s:unknown):PresetSection=>{
        if(!object(s)||!validToken(s.moduleId)||!validVersion(s.version)||!Object.hasOwn(s,'data')||ids.has(s.moduleId))
            return error('Некорректный или повторяющийся раздел пресета.');
        ids.add(s.moduleId);return {moduleId:s.moduleId,version:s.version,data:s.data as JsonValue};
    });
    return {version:1,id:raw.id,name:raw.name.trim(),sections};
}
export function readGridPreset(raw:unknown):GridPreset {return parsePreset(decode(raw,presetLimits.file));}
export function readPresetCatalog(raw:unknown):PresetCatalog {
    const v=decode(raw,presetLimits.catalog);
    if(!object(v)||v.version!==1||!Array.isArray(v.presets)||v.presets.length>presetLimits.maxPresets||
        !(v.defaultId===null||validToken(v.defaultId)))return error('Некорректный каталог пресетов.');
    const ids=new Set<string>(),presets=v.presets.map(p=>{
        const preset=parsePreset(p);
        if(bytes(preset)>presetLimits.file||ids.has(preset.id))return error('Слишком большой или повторяющийся пресет.');
        ids.add(preset.id);return preset;
    });
    if(v.defaultId!==null&&!ids.has(v.defaultId))return error('Пресет по умолчанию отсутствует.');
    return {version:1,defaultId:v.defaultId,presets};
}
export function captureGridPreset(participants:readonly PresetParticipant[],id:string,name:string):GridPreset {
    return parsePreset(copyJson({version:1,id,name,sections:participants.map(({id:moduleId,adapter})=>({moduleId,version:adapter.version,data:adapter.snapshot}))},presetLimits.file,true));
}
/** All supported sections are preflighted before any commit; missing sections leave state unchanged. */
export function prepareGridPreset(raw:unknown,participants:readonly PresetParticipant[]){
    const preset=readGridPreset(raw),byId=new Map(participants.map(p=>[p.id,p.adapter]));
    const result:PresetApplyResult={applied:[],skipped:[]};
    const commits:(()=>void)[]=[];
    for(const section of preset.sections){
        const adapter=byId.get(section.moduleId);
        if(!adapter||adapter.readOnly){
            result.skipped.push({moduleId:section.moduleId,reason:adapter?'readOnly':'unavailable'});continue;
        }
        if(adapter.version!==section.version)return error('Несовместимая версия раздела: '+section.moduleId);
        try{commits.push(adapter.prepare(section.data));}
        catch(e){return error('Раздел '+section.moduleId+': '+(e instanceof Error?e.message:String(e)));}
        result.applied.push(section.moduleId);
    }
    return {preset,result,commit:()=>{for(const commit of commits)commit();return result;}};
}
export function applyGridPreset(raw:unknown,participants:readonly PresetParticipant[]):PresetApplyResult {
    return prepareGridPreset(raw,participants).commit();
}
