import { versionedPreset } from '../modular/presetContract.js';
import { useId, useLayoutEffect, useRef } from 'react';
import type { GridSettingsTab, InteractionContext } from '../modular/types.js';
import { DEFAULT, readSettings, type TableSettings } from '../modular/tableSettings.js';
export type { TableSettings } from '../modular/tableSettings.js';
import './settings.css';

import { SETTINGS_DIALOG as DIALOG, CLOSED_SETTINGS as CLOSED } from '../modular/chartBridge.js';
const TABLE = 'pg.settings.table';
export interface SettingsHostOptions {
    /** Toolbar trigger is visible by default; false requires a context-menu host. */
    showButton?: boolean;
}
export interface SettingsOptions extends SettingsHostOptions {
    /** Unique per table. Persists only this module's table options. */
    storageKey?: string;
    onStorageError?: (error:unknown)=>void;
}
function SettingsDialog({tabs,active,choose,close}:{
    tabs:readonly GridSettingsTab[]; active:string|null; choose:(id:string)=>void; close:()=>void;
}) {
    const ref=useRef<HTMLDialogElement>(null), button=useRef<HTMLButtonElement>(null);
    const id=useId();
    const selected=tabs.find(t=>t.id===active)??tabs[0];
    useLayoutEffect(()=>{
        const el=ref.current;if(!el)return;
        el.showModal();button.current?.focus();
        return ()=>{if(el.open)el.close();};
    },[]);
    return <dialog ref={ref} className="pg__settings-dialog" aria-labelledby={id+'-title'}
        onCancel={e=>{e.preventDefault();close();}} onClick={e=>{
            if(e.target!==e.currentTarget)return;
            const r=e.currentTarget.getBoundingClientRect();
            if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
        }}>
        <div className="pg__settings-frame">
            <header><h2 id={id+'-title'}>Настройки таблицы</h2><button ref={button} type="button" className="pg__settings-close" aria-label="Закрыть настройки" onClick={close}>×</button></header>
            <div className="pg__settings-body">
                <div className="pg__settings-tabs" role="tablist" aria-label="Разделы настроек" aria-orientation="vertical" onKeyDown={e=>{
                    if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
                    const i=tabs.findIndex(t=>t.id===selected?.id);
                    const n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+tabs.length+(e.key==='ArrowDown'||e.key==='ArrowRight'?1:-1))%tabs.length;
                    const next=tabs[n];if(!next)return;
                    e.preventDefault();choose(next.id);
                    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[n]?.focus();
                }}>
                    {tabs.map((tab,i)=><button type="button" role="tab" id={id+'-tab-'+i} key={tab.id}
                        aria-selected={tab.id===selected?.id} aria-controls={id+'-panel'} tabIndex={tab.id===selected?.id?0:-1}
                        onClick={()=>choose(tab.id)}>{tab.label}</button>)}
                </div>
                <div role="tabpanel" className="pg__settings-content" id={id+'-panel'} aria-labelledby={selected?id+'-tab-'+tabs.indexOf(selected):undefined}>
                    {selected ? <div key={selected.id}>{selected.render()}</div> : <p>Нет доступных настроек.</p>}
                </div>
            </div>
            <footer><button type="button" onClick={close}>Готово</button></footer>
        </div>
    </dialog>;
}
function TablePanel<T,P>({ctx,state,change}:{ctx:InteractionContext<T,P>;state:TableSettings;change:(next:TableSettings)=>void}) {
    const height=state.rowHeight??(typeof ctx.tableOptions.rowHeight==='number'?ctx.tableOptions.rowHeight:32);
    const defaults={stickyHeader:ctx.tableOptions.stickyHeader??true,showHeader:ctx.tableOptions.showHeader??true,
        showGroups:ctx.tableOptions.showGroups??false,rowNumbers:false,hideScrollbars:false};
    const options=[
        ['stickyHeader','Закрепить заголовок'],['showHeader','Показывать заголовок'],
        ['showGroups','Объединённые заголовки'],['rowNumbers','Нумерация строк'],['hideScrollbars','Скрыть полосы прокрутки'],
    ] as const;
    return <div className="pg__settings-fields">
        <h3>Таблица</h3>
        <label className="pg__settings-field"><span>Высота строки</span><div className="pg__settings-height">
            <input type="range" min={24} max={160} value={Math.max(24,Math.min(height,160))}
                aria-label="Высота строки" onChange={e=>change({...state,rowHeight:Number(e.target.value)})}/>
            <output>{height} px</output>
        </div></label>
        {options.map(([key,label])=><label className="pg__settings-toggle" key={key}>
            <span>{label}</span><input type="checkbox" checked={state[key]??defaults[key]} onChange={e=>change({...state,[key]:e.target.checked})}/>
        </label>)}
        <button type="button" onClick={()=>change(DEFAULT)}>Сбросить параметры таблицы</button>
    </div>;
}
export function createSettingsModule(options:SettingsOptions={}) {
    let fallback=DEFAULT;
    if(options.storageKey)try{
        const saved=typeof localStorage!=='undefined'?localStorage.getItem(options.storageKey):null;
        if(saved)fallback=readSettings(JSON.parse(saved));
    }catch{/* use defaults */}
    const read=<T,P>(ctx:InteractionContext<T,P>)=>ctx.getInteractionState(TABLE,fallback);
    const change=<T,P>(ctx:InteractionContext<T,P>,next:TableSettings)=>{
        ctx.updateInteractionState(TABLE,fallback,()=>next);
        if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(err){options.onStorageError?.(err);}
    };
    return Object.freeze({
        ...createSettingsHostModule(options),
        preset<T,P>(ctx:InteractionContext<T,P>){return versionedPreset(read(ctx),readSettings,next=>change(ctx,next),false);},
        configureTable<T,P>(ctx:InteractionContext<T,P>) {
            const s=read(ctx);
            return {
                ...(s.rowHeight===undefined?{}:{rowHeight:s.rowHeight}),
                ...(s.stickyHeader===undefined?{}:{stickyHeader:s.stickyHeader}),
                ...(s.showHeader===undefined?{}:{showHeader:s.showHeader}),
                ...(s.showGroups===undefined?{}:{showGroups:s.showGroups}),
                ...(s.hideScrollbars?{className:[ctx.tableOptions.className,'pg__hide-scrollbars'].filter(Boolean).join(' ')}:{}),
            };
        },
        decorateInteractionColumns<T,P>(columns:readonly import('../modular/types.js').ResolvedGridColumn<T,P>[],ctx:InteractionContext<T,P>) {
            if(!read(ctx).rowNumbers)return columns;
            const id='__pg_row_numbers__';
            if(columns.some(c=>c.id===id))throw new Error('PainlessGrid: reserved column ID '+id);
            const number:import('../modular/types.js').ResolvedGridColumn<T,P>={id,width:54,pin:'left',align:'center',header:'№',label:'№',resizable:false,sortable:false,filterable:false,
                renderCell:({index})=>index+1};
            const index=columns[0]?.id==='__pg_row_selection__'?1:0;
            return [...columns.slice(0,index),number,...columns.slice(index)];
        },
        settingsTabs<T,P>(ctx:InteractionContext<T,P>):readonly GridSettingsTab[] {
            return [{id:'table',label:'Таблица',render:()=> <TablePanel ctx={ctx} state={read(ctx)} change={next=>change(ctx,next)}/>}];
        },
    });
}
/** Minimal settings surface: only the tabs provided by installed modules. */
export function createSettingsHostModule(options:SettingsHostOptions={}) {
    const open=<T,P>(ctx:InteractionContext<T,P>)=>ctx.updateInteractionState(DIALOG,CLOSED,old=>({...old,open:true}));
    return Object.freeze({
        id:'settings',
        ...(options.showButton===false?{requiresUI:['context-menu'] as const}:{}),
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>) {return [{id:'open',group:'Таблица',label:'Настройки таблицы',run:()=>open(ctx)}];},
        renderInteractionToolbar<T,P>(ctx:InteractionContext<T,P>){
            return (options.showButton??true)?<button type="button" className="pg__settings-trigger" onClick={()=>open(ctx)}>Настройки</button>:null;
        },
        renderInteraction<T,P>(ctx:InteractionContext<T,P>){
            const s=ctx.getInteractionState(DIALOG,CLOSED);
            if(!s.open)return null;
            const all=ctx.getSettingsTabs();
            const tabs=[...all.filter(t=>t.id==='settings:table'),...all.filter(t=>t.id!=='settings:table')];
            return <SettingsDialog tabs={tabs} active={s.tab}
                choose={tab=>ctx.updateInteractionState(DIALOG,CLOSED,old=>({...old,tab}))}
                close={()=>ctx.updateInteractionState(DIALOG,CLOSED,old=>({...old,open:false}))}/>;
        },
    });
}
export const SettingsHostModule=/* @__PURE__ */ createSettingsHostModule();
export const SettingsModule=/* @__PURE__ */ createSettingsModule();
