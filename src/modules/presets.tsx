import { useEffect, useRef, useState } from 'react';
import { applyGridPreset, captureGridPreset, emptyPresetCatalog, prepareGridPreset, presetLimits, readGridPreset, readPresetCatalog } from '../engine/modularPresets.js';
import type { GridPreset, PresetCatalog, PresetApplyResult, PresetParticipant } from '../engine/modularPresets.js';
import type { InteractionContext } from '../modular/types.js';
import type { PresetAdapter, PresetCodec } from '../modular/presetContract.js';
import { SETTINGS_DIALOG, CLOSED_SETTINGS } from '../modular/chartBridge.js';
import './presets.css';

export { applyGridPreset, captureGridPreset, emptyPresetCatalog, prepareGridPreset, presetLimits, readGridPreset, readPresetCatalog };
export type { GridPreset, PresetCatalog, PresetApplyResult, PresetParticipant, JsonValue, PresetSection } from '../engine/modularPresets.js';
export interface PresetApi {
    capture(name:string,moduleIds?:readonly string[]):GridPreset;
    apply(preset:unknown):PresetApplyResult;
    getCatalog():PresetCatalog;
    setCatalog(catalog:unknown):void;
}
export interface PresetOptions {
    /** Programmatic capture/application without a settings host. */
    headless?:boolean;
    /** Unique per Grid. No write when omitted. */
    storageKey?:string;
    /** Controlled catalog, e.g. loaded from a backend and saved in onChange. */
    catalog?:PresetCatalog;
    onChange?:(catalog:PresetCatalog)=>void;
    initialCatalog?:PresetCatalog;
    /** Applied once when this module mounts; takes priority over catalog.defaultId. */
    initialPreset?:GridPreset;
    /** Host API; pass a separate ref per Grid. */
    apiRef?:{current:PresetApi|null};
    onApply?:(result:PresetApplyResult)=>void;
    onError?:(error:unknown)=>void;
}
const KEY='pg.presets.catalog';
const labels:Record<string,string>={sorting:'Сортировка',filtering:'Быстрые фильтры',resizing:'Ширина колонок','column-layout':'Колонки','advanced-filtering':'Расширенные фильтры',formatting:'Оформление',analytics:'Итоги и группировка',formulas:'Личные формулы',pivot:'Сводная',charts:'Графики',settings:'Таблица'};
const label=(id:string)=>Object.prototype.hasOwnProperty.call(labels,id)?labels[id]:id;
const err=(e:unknown)=>e instanceof Error?e.message:String(e);
const uid=()=>globalThis.crypto?.randomUUID?.()??'preset-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const fail=():never=>{throw new Error('Некорректные данные модуля.');};
const isRecord=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
function simpleAdapter<T,P>(ctx:InteractionContext<T,P>,codec:PresetCodec):PresetAdapter|undefined{
    if(codec==='text-map'&&ctx.hasModule('advanced-filtering')||codec==='width-map'&&ctx.hasModule('column-layout'))return undefined;
    if(codec==='sort-rules'){
        const state=ctx.getState<readonly {columnId:string;direction:'asc'|'desc'}[]>([]);
        return {version:1,snapshot:state,prepare(raw){
            if(!Array.isArray(raw))return fail();
            const seen=new Set<string>();
            const next=raw.map(x=>{
                if(!isRecord(x)||typeof x.columnId!=='string'||!x.columnId||seen.has(x.columnId)||(x.direction!=='asc'&&x.direction!=='desc'))return fail();
                seen.add(x.columnId);return {columnId:x.columnId,direction:x.direction as 'asc'|'desc'};
            });
            return ()=>ctx.updateState(state,()=>next);
        }};
    }
    const state=ctx.getState<ReadonlyMap<string,string|number>>(new Map());
    return {version:1,snapshot:[...state],prepare(raw){
        if(!Array.isArray(raw))return fail();
        const next=new Map<string,string|number>();
        for(const pair of raw){
            if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||!pair[0]||next.has(pair[0]))return fail();
            const v:unknown=pair[1];
            if(codec==='text-map'&&typeof v==='string')next.set(pair[0],v);
            else if(codec==='width-map'&&typeof v==='number'&&Number.isFinite(v))next.set(pair[0],Math.max(48,Math.min(1200,Math.round(v))));
            else return fail();
        }
        return ()=>ctx.updateState(state,()=>next);
    }};
}
function participants<T,P>(ctx:InteractionContext<T,P>):PresetParticipant[]{
    return (ctx.getPresetParticipants?.()??[]).flatMap(p=>{
        const adapter=typeof p.adapter==='function'?p.adapter(p.context):simpleAdapter(p.context,p.adapter);
        return adapter?[{id:p.id,adapter}]:[];
    });
}
function download(preset:GridPreset){
    const url=URL.createObjectURL(new Blob([JSON.stringify(preset)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=(preset.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100)||'preset')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function PresetPanel<T,P>({ctx,catalog,change,apply,readOnly}:{ctx:InteractionContext<T,P>;catalog:PresetCatalog;change:(c:PresetCatalog)=>void;apply:(p:unknown)=>PresetApplyResult;readOnly:boolean}){
    const [name,setName]=useState(''),[selected,setSelected]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState('');
    const importRequest=useRef(0);
    const [imported,setImported]=useState<GridPreset|null>(null);
    const [sectionIds,setSectionIds]=useState<ReadonlySet<string>|null>(null);
    const file=useRef<HTMLInputElement>(null);
    const current=catalog.presets.find(p=>p.id===selected);
    const active=participants(ctx);
    const included=sectionIds??new Set(active.map(p=>p.id));
    const sectionLabel=(id:string)=>active.find(p=>p.id===id)?.adapter.label??label(id);
    const snapshot=()=>captureGridPreset(active.filter(p=>included.has(p.id)),uid(),name.trim());
    const act=(run:()=>void)=>{setError('');setMessage('');try{run();}catch(e){setError(err(e));}};
    const describe=(result:PresetApplyResult)=>'Применено разделов: '+result.applied.length+(result.skipped.length?'. Пропущено: '+result.skipped.map(s=>sectionLabel(s.moduleId)+' ('+(s.reason==='readOnly'?'только чтение':'модуль недоступен')+')').join(', '):'');
    const chosen=imported??current;
    const commitImported=()=>{if(!imported)return;const next={...imported,id:uid()};change({...catalog,presets:[...catalog.presets,next]});setSelected(next.id);setImported(null);setMessage('Импортирован: '+next.name);};
    return <div className="pg__preset-panel">
        <h3>Пресеты таблицы</h3>
        <div className="pg__preset-create">
            <label>Название<input aria-label="Название пресета" maxLength={200} value={name} onChange={e=>setName(e.target.value)} placeholder="Например, анализ прибыли"/></label>
            <button type="button" disabled={readOnly||!name.trim()||!active.some(p=>included.has(p.id))} onClick={()=>act(()=>{const p=snapshot();change({...catalog,presets:[...catalog.presets,p]});setSelected(p.id);setImported(null);setName('');setMessage('Пресет сохранён.');})}>Сохранить текущие настройки</button>
        </div>
        <fieldset className="pg__preset-sections"><legend>Разделы для сохранения</legend>
            {active.length?active.map(p=><label key={p.id}><input type="checkbox" checked={included.has(p.id)} onChange={e=>{const next=new Set(included);e.target.checked?next.add(p.id):next.delete(p.id);setSectionIds(next);}}/>{sectionLabel(p.id)}{p.adapter.readOnly?' (только чтение)':''}</label>):<span>Нет модулей с сохраняемой конфигурацией.</span>}
        </fieldset>
        <div className="pg__preset-list" role="group" aria-label="Сохранённые пресеты">
            {catalog.presets.length?catalog.presets.map(p=><button type="button" key={p.id} aria-pressed={!imported&&selected===p.id} onClick={()=>{setSelected(p.id);setImported(null);setError('');setMessage('');}}>
                <span>{p.name}</span><small>{p.sections.length} разд.{catalog.defaultId===p.id?' · По умолчанию':''}</small>
            </button>):<span className="pg__preset-muted">Сохранённых пресетов пока нет.</span>}
        </div>
        <div className="pg__preset-actions">
            <button type="button" onClick={()=>file.current?.click()}>Импорт JSON</button>
            <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Файл пресета" onChange={async e=>{
                const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(!f)return;
                const request=++importRequest.current;setError('');setMessage('');try{if(f.size>presetLimits.file)throw new Error('Файл слишком большой.');const p=readGridPreset(await f.text());if(request===importRequest.current){setImported(p);setSelected('');}}
                catch(e){if(request===importRequest.current)setError(err(e));}
            }}/>
            <button type="button" disabled={!chosen} onClick={()=>act(()=>{if(chosen)download(chosen);})}>Скачать JSON</button>
        </div>
        {chosen&&<div className="pg__preset-detail">
            <strong>{chosen.name}{imported?' · Импорт (ещё не сохранён)':''}</strong>
            <ul>{chosen.sections.map(s=>{const a=active.find(p=>p.id===s.moduleId)?.adapter;return <li key={s.moduleId}>{sectionLabel(s.moduleId)}{!a?' — недоступен':a.readOnly?' — только чтение':a.version!==s.version?' — несовместимая версия':''}</li>;})}</ul>
            <div className="pg__preset-actions">
                <button type="button" disabled={!chosen.sections.some(s=>active.some(p=>p.id===s.moduleId&&!p.adapter.readOnly))} onClick={()=>act(()=>setMessage(describe(apply(chosen))))}>Применить пресет</button>
                {imported?<button type="button" disabled={readOnly} onClick={()=>act(commitImported)}>Сохранить импортированный</button>:<>
                    <button type="button" disabled={readOnly} onClick={()=>act(()=>{if(!current)return;change({...catalog,defaultId:catalog.defaultId===current.id?null:current.id});})}>{catalog.defaultId===current?.id?'Убрать по умолчанию':'По умолчанию'}</button>
                    <button type="button" disabled={readOnly||!name.trim()} onClick={()=>act(()=>{if(!current)return;change({...catalog,presets:catalog.presets.map(p=>p.id===current.id?{...p,name:name.trim()}:p)});setName('');setMessage('Название обновлено.');})}>Переименовать</button>
                    <button type="button" disabled={readOnly||!active.some(p=>included.has(p.id))} onClick={()=>act(()=>{if(!current)return;const next=captureGridPreset(active.filter(p=>included.has(p.id)),current.id,current.name);change({...catalog,presets:catalog.presets.map(p=>p.id===current.id?next:p)});setMessage('Пресет обновлён.');})}>Обновить из текущих настроек</button>
                    <button type="button" disabled={readOnly} onClick={()=>act(()=>{if(!current)return;change({...catalog,defaultId:catalog.defaultId===current.id?null:catalog.defaultId,presets:catalog.presets.filter(p=>p.id!==current.id)});setSelected('');setMessage('Пресет удалён.');})}>Удалить</button>
                </>}
            </div>
        </div>}
        {readOnly&&<p className="pg__preset-muted">Каталог управляется приложением и доступен только для чтения.</p>}
        {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    </div>;
}
function Controller({api,options,catalog}:{api:PresetApi;options:PresetOptions;catalog:PresetCatalog}){
    const latest=useRef(api);latest.current=api;
    const initialized=useRef(false);
    const [error,setError]=useState('');
    useEffect(()=>{
        if(initialized.current)return;initialized.current=true;
        const initial=options.initialPreset??catalog.presets.find(p=>p.id===catalog.defaultId);
        if(initial)try{latest.current.apply(initial);}catch(e){setError(err(e));options.onError?.(e);}
    },[catalog,options]);
    useEffect(()=>{
        const ref=options.apiRef;if(!ref)return;
        const handle:PresetApi={capture:(n,ids)=>latest.current.capture(n,ids),apply:p=>latest.current.apply(p),getCatalog:()=>latest.current.getCatalog(),setCatalog:c=>latest.current.setCatalog(c)};
        ref.current=handle;return ()=>{if(ref.current===handle)ref.current=null;};
    },[options.apiRef]);
    return error?<span role="alert">Пресет по умолчанию: {error}</span>:null;
}
export function createPresetModule(options:PresetOptions={}){
    let fallback=options.initialCatalog?readPresetCatalog(options.initialCatalog):emptyPresetCatalog;
    const controlled=options.catalog===undefined?undefined:readPresetCatalog(options.catalog);
    if(options.storageKey&&controlled===undefined)try{const saved=typeof localStorage==='undefined'?null:localStorage.getItem(options.storageKey);if(saved)fallback=readPresetCatalog(saved);}catch{/* invalid/unavailable storage */}
    const read=<T,P>(ctx:InteractionContext<T,P>)=>controlled??ctx.getInteractionState(KEY,fallback);
    function change<T,P>(ctx:InteractionContext<T,P>,raw:unknown){
        const next=readPresetCatalog(raw);
        if(controlled!==undefined&&!options.onChange)throw new Error('Каталог доступен только для чтения.');
        if(controlled===undefined){
            // Do not announce success if persistence failed.
            if(options.storageKey){try{localStorage.setItem(options.storageKey,JSON.stringify(next));}catch(e){options.onError?.(e);throw e;}}
            ctx.updateInteractionState(KEY,fallback,()=>next);
            if(options.storageKey)fallback=next;
        }
        options.onChange?.(next);
    }
    const makeApi=<T,P>(ctx:InteractionContext<T,P>):PresetApi=>({
        capture:(name,ids)=>captureGridPreset(participants(ctx).filter(p=>ids===undefined||ids.includes(p.id)),uid(),name),
        apply:raw=>{const result=applyGridPreset(raw,participants(ctx));options.onApply?.(result);return result;},
        getCatalog:()=>readPresetCatalog(read(ctx)),
        setCatalog:raw=>change(ctx,raw),
    });
    return Object.freeze({id:'presets',requiresUI:['settings'] as const,headless:options.headless===true,
        settingsTabs<T,P>(ctx:InteractionContext<T,P>){return [{id:'presets',label:'Пресеты',render:()=> <PresetPanel ctx={ctx} catalog={read(ctx)} change={c=>change(ctx,c)} apply={p=>makeApi(ctx).apply(p)} readOnly={controlled!==undefined&&!options.onChange}/>}];},
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>){return [{id:'open',group:'Таблица',label:'Пресеты',run:()=>ctx.updateInteractionState(SETTINGS_DIALOG,CLOSED_SETTINGS,()=>({open:true,tab:'presets:presets'}))}];},
        renderInteraction<T,P>(ctx:InteractionContext<T,P>){return <Controller api={makeApi(ctx)} options={options} catalog={read(ctx)}/>;},
    });
}
export const PresetModule=/* @__PURE__ */ createPresetModule();
