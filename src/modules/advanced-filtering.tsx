import { versionedPreset } from '../modular/presetContract.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { GridIcon } from '../GridIcon.js';
import type { GridMenuTarget, InteractionContext, ModuleContext, ResolvedGridColumn } from '../modular/types.js';
import { activeAdvancedFilter, advancedOperators, defaultAdvancedFilter, emptyAdvancedFilters, filterAdvancedRows,
    getAdvancedFacets, readAdvancedFilters, replaceAdvancedFilter, validAdvancedClause } from '../engine/advancedFiltering.js';
import type { AdvancedColumnFilter, AdvancedFilterClause, AdvancedFilterOperator, AdvancedFilterState, AdvancedFilterType } from '../engine/advancedFiltering.js';
import { valueKey } from '../engine/filtering.js';
import './advanced-filtering.css';

export type { AdvancedColumnFilter, AdvancedFilterClause, AdvancedFilterOperator, AdvancedFilterState, AdvancedFilterType } from '../engine/advancedFiltering.js';
export { readAdvancedFilters, emptyAdvancedFilters, filterAdvancedRows, getAdvancedFacets } from '../engine/advancedFiltering.js';
export interface AdvancedFilteringOptions {
    initialState?: AdvancedFilterState;
    /** Controlled mode: caller must update state after onChange. */
    state?: AdvancedFilterState;
    onChange?: (state: AdvancedFilterState)=>void;
    storageKey?:string;
    onStorageError?: (error:unknown)=>void;
    showSearch?:boolean;
}
const OPEN='pg.advanced-filtering.open';
type OpenFilter={columnId:string;anchor?:HTMLElement|undefined}|null;
const names:Record<AdvancedFilterOperator,string>={
    contains:'Содержит',notContains:'Не содержит',startsWith:'Начинается с',endsWith:'Заканчивается на',
    equals:'Равно',notEquals:'Не равно',in:'В списке',empty:'Пусто',notEmpty:'Не пусто',
    gt:'Больше',gte:'Больше или равно',lt:'Меньше',lte:'Меньше или равно',between:'Между',
};
const types:Record<AdvancedFilterType,string>={text:'Текст',number:'Число',date:'Дата'};
type Change=(next:AdvancedFilterState)=>void;
function columnsOf<T,P>(ctx:ModuleContext<T,P>){return ctx.columns.filter(c=>c.getValue&&c.filterable!==false);}
function Search({value,commit}:{value:string;commit:(text:string)=>void}){
    const [draft,setDraft]=useState(value);
    return <div className="pg__af-search">
        <input type="search" aria-label="Поиск по таблице" placeholder="Поиск по таблице" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();commit(draft);}}}/>
        <button type="button" disabled={draft===value} onClick={()=>commit(draft)}>Найти</button>
        {(draft||value)&&<button type="button" aria-label="Очистить поиск" onClick={()=>{setDraft('');commit('');}}>×</button>}
    </div>;
}
function ClauseEditor({filter,change,initialType}:{filter:AdvancedColumnFilter;change:(f:AdvancedColumnFilter)=>void;initialType:AdvancedFilterType}){
    const update=(i:number,clause:AdvancedFilterClause)=>change({...filter,clauses:filter.clauses.map((c,j)=>i===j?clause:c)});
    return <div className="pg__af-editor">
        {filter.clauses.length>1&&<label className="pg__af-mode">Соединить условия
            <select aria-label="Логика условий" value={filter.mode} onChange={e=>change({...filter,mode:e.target.value==='or'?'or':'and'})}>
                <option value="and">И — все условия</option><option value="or">ИЛИ — любое условие</option>
            </select>
        </label>}
        {filter.clauses.map((c,i)=><div className="pg__af-clause" key={i}>
            <div className="pg__af-clause-head">
                <select aria-label={'Тип условия '+(i+1)} value={c.type} onChange={e=>{
                    const type=e.target.value as AdvancedFilterType;
                    update(i,{type,operator:type==='text'?'contains':'equals',value:''});
                }}>{Object.entries(types).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
                <select aria-label={'Оператор '+(i+1)} value={c.operator} onChange={e=>update(i,{...c,operator:e.target.value as AdvancedFilterOperator})}>
                    {advancedOperators[c.type].map(v=><option key={v} value={v}>{names[v]}</option>)}
                </select>
                <button type="button" className="pg__af-square" aria-label={'Удалить условие '+(i+1)} onClick={()=>change({...filter,clauses:filter.clauses.filter((_,j)=>i!==j)})}>×</button>
            </div>
            {c.operator!=='empty'&&c.operator!=='notEmpty'&&<div className="pg__af-values">
                {c.operator==='in'?<textarea rows={3} aria-label={'Значение '+(i+1)} placeholder="Через точку с запятой или новую строку" value={c.value} onChange={e=>update(i,{...c,value:e.target.value})}/>:
                    <input type={c.type==='date'?'date':'text'} inputMode={c.type==='number'?'decimal':undefined} aria-label={'Значение '+(i+1)} value={c.value} onChange={e=>update(i,{...c,value:e.target.value})}/>}
                {c.operator==='between'&&<input type={c.type==='date'?'date':'text'} inputMode={c.type==='number'?'decimal':undefined} aria-label={'Второе значение '+(i+1)} value={c.second??''} onChange={e=>update(i,{...c,second:e.target.value})}/>}
            </div>}
            {!validAdvancedClause(c)&&<small className="pg__af-invalid">Введите корректное значение</small>}
        </div>)}
        <button type="button" onClick={()=>change({...filter,clauses:[...filter.clauses,{type:initialType,operator:initialType==='text'?'contains':'equals',value:''}]})}>+ Добавить условие</button>
    </div>;
}
function Facets<T,P>({ctx,state,draft,change}:{ctx:ModuleContext<T,P>;state:AdvancedFilterState;draft:AdvancedColumnFilter;change:(f:AdvancedColumnFilter)=>void}){
    const values=useMemo(()=>getAdvancedFacets(draft.columnId,ctx.sourceRows,ctx.sourceColumns,state),[draft.columnId,ctx.sourceRows,ctx.sourceColumns,state]);
    const [query,setQuery]=useState(''),[scroll,setScroll]=useState(0);
    const list=useRef<HTMLDivElement>(null);
    const visible=useMemo(()=>values.filter(v=>v.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),[values,query]);
    const selected=useMemo(()=>draft.selectedKeys===undefined?null:new Set(draft.selectedKeys),[draft.selectedKeys]);
    const first=Math.max(0,Math.min(Math.floor(scroll/30)-3,visible.length-1));
    const set=(keys?:string[])=>{const next={...draft};if(keys===undefined)delete next.selectedKeys;else next.selectedKeys=keys;change(next);};
    return <div className="pg__af-facets">
        {ctx.hasModule('data-source')&&<small>Список только с загруженной страницы. При выборе значений во всём источнике останутся только указанные ключи.</small>}
        <input type="search" aria-label="Поиск по значениям" placeholder="Поиск по значениям" value={query} onChange={e=>{setQuery(e.target.value);setScroll(0);if(list.current)list.current.scrollTop=0;}}/>
        <div className="pg__af-actions">
            <button type="button" onClick={()=>set()}>Все значения</button><button type="button" onClick={()=>set([])}>Снять все</button>
            {query&&<button type="button" onClick={()=>set(visible.map(v=>v.key))}>Только найденные</button>}
            <span>Выбрано: {selected?.size??values.length}</span>
        </div>
        <div className="pg__af-facet-list" ref={list} onScroll={e=>setScroll(e.currentTarget.scrollTop)}>
            {!visible.length&&<span>Нет совпадений</span>}
            <div style={{height:visible.length*30,position:'relative'}}>
                {visible.slice(first,first+15).map((v,i)=><label className="pg__af-facet" key={v.key} style={{top:(first+i)*30}} title={v.key}>
                    <input type="checkbox" checked={!selected||selected.has(v.key)} onChange={e=>{
                        const next=new Set(selected??values.map(v=>v.key));if(e.target.checked)next.add(v.key);else next.delete(v.key);set([...next]);
                    }}/><span>{v.label}</span><small>{v.count}</small>
                </label>)}
            </div>
        </div>
    </div>;
}
function Editor<T,P>({ctx,state,column,commit,close}:{ctx:ModuleContext<T,P>;state:AdvancedFilterState;column:ResolvedGridColumn<T,P>;commit:Change;close?:()=>void}){
    const filter=state.filters.find(f=>f.columnId===column.id);
    const [draft,setDraft]=useState(()=>filter??defaultAdvancedFilter(column.id));
    useEffect(()=>setDraft(filter??defaultAdvancedFilter(column.id)),[filter,column.id]);
    const [tab,setTab]=useState(filter?.selectedKeys!==undefined?'values':'conditions');
    const initialType=useMemo(()=>{
        for(const row of ctx.sourceRows.slice(0,100)){
            const v=column.getValue?.(row);if(v==null||v==='')continue;
            return v instanceof Date?'date':typeof v==='number'?'number':'text';
        }
        return 'text';
    },[ctx.sourceRows,column.getValue]);
    const apply=()=>{commit(replaceAdvancedFilter(state,draft));close?.();};
    return <div className="pg__af-body">
        {!close&&<label className="pg__af-mode">Быстрый фильтр<input value={draft.quick??''} onChange={e=>setDraft({...draft,quick:e.target.value})}/></label>}
        <div className="pg__af-tabs"><button type="button" aria-pressed={tab==='conditions'} onClick={()=>setTab('conditions')}>Условия ({draft.clauses.length})</button>
            <button type="button" aria-pressed={tab==='values'} onClick={()=>setTab('values')}>Значения{draft.selectedKeys!==undefined?' ('+draft.selectedKeys.length+')':''}</button></div>
        {tab==='conditions'?<ClauseEditor filter={draft} change={setDraft} initialType={initialType}/>:<Facets ctx={ctx} state={state} draft={draft} change={setDraft}/>}
        <div className="pg__af-actions pg__af-footer">
            <button type="button" onClick={()=>{const f=defaultAdvancedFilter(column.id);setDraft(f);commit(replaceAdvancedFilter(state,f));close?.();}}>Сбросить</button>
            {close&&<button type="button" onClick={close}>Отмена</button>}
            <button type="button" className="pg__af-primary" disabled={draft.clauses.some(c=>!validAdvancedClause(c))} onClick={apply}>Применить</button>
        </div>
    </div>;
}
function Dialog<T,P>({ctx,state,column,commit,close,position}:{ctx:InteractionContext<T,P>;state:AdvancedFilterState;column:ResolvedGridColumn<T,P>;commit:Change;close:()=>void;position:NonNullable<OpenFilter>}){
    const ref=useRef<HTMLDivElement>(null),closeRef=useRef(close);
    closeRef.current=close;
    const dismiss=()=>{closeRef.current();position.anchor?.focus({preventScroll:true});};
    useLayoutEffect(()=>{
        const el=ref.current!,anchor=position.anchor;
        const reposition=()=>{
            const rect=anchor?.isConnected?anchor.getBoundingClientRect():null;
            const margin=8,gap=6,below=rect?window.innerHeight-rect.bottom-gap-margin:window.innerHeight-2*margin;
            const above=rect?rect.top-gap-margin:0;
            const placeAbove=Boolean(rect&&below<Math.min(el.scrollHeight,360)&&above>below);
            el.style.maxHeight=Math.max(0,rect?(placeAbove?above:below):below)+'px';
            const width=el.offsetWidth,height=el.offsetHeight;
            el.style.left=Math.max(margin,Math.min(rect?rect.right-width:(window.innerWidth-width)/2,window.innerWidth-width-margin))+'px';
            el.style.top=Math.max(margin,rect?(placeAbove?rect.top-gap-height:rect.bottom+gap):(window.innerHeight-height)/2)+'px';
        };
        reposition();
        const observer=new ResizeObserver(reposition);observer.observe(el);
        const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!el.contains(e.target)&&!anchor?.contains(e.target))closeRef.current();};
        const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeRef.current();anchor?.focus({preventScroll:true});}};
        const scroll=(e:Event)=>{if(!(e.target instanceof Node&&el.contains(e.target)))closeRef.current();};
        const resize=()=>closeRef.current();
        document.addEventListener('pointerdown',outside,true);
        document.addEventListener('keydown',key,true);
        window.addEventListener('scroll',scroll,true);
        window.addEventListener('resize',resize);
        el.querySelector<HTMLButtonElement>('.pg__af-tabs button')?.focus({preventScroll:true});
        return ()=>{observer.disconnect();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);window.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',resize);};
    },[position]);
    const viewport=ctx.getTable()?.getElement();
    const computed=viewport?getComputedStyle(viewport):null;
    const theme=computed?{font:computed.font,color:computed.color,colorScheme:computed.colorScheme,
        '--pg-af-surface':computed.getPropertyValue('--vt-resolved-surface'),
        '--pg-af-border':computed.getPropertyValue('--vt-resolved-border'),
        '--pg-af-accent':computed.getPropertyValue('--vt-resolved-accent'),
        '--pg-af-on-accent':computed.getPropertyValue('--color-on-primary')||'#fff',
    } as CSSProperties:undefined;
    return createPortal(<div ref={ref} className="pg__af-dialog" role="dialog" aria-label={'Фильтр: '+column.label} style={theme}>
        <header><strong>{column.label}</strong><button type="button" aria-label="Закрыть фильтр" className="pg__af-square" onClick={dismiss}><GridIcon name="close"/></button></header>
        <Editor ctx={ctx} state={state} column={column} commit={commit} close={dismiss}/>
    </div>,document.body);
}
function SettingsPanel<T,P>({ctx,state,commit}:{ctx:ModuleContext<T,P>;state:AdvancedFilterState;commit:Change}){
    const [id,setId]=useState(''),[query,setQuery]=useState('');
    const columns=columnsOf(ctx),filtered=columns.filter(c=>(c.label+' '+(c.category??'')).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
    const column=filtered.find(c=>c.id===id)??filtered[0];
    return <div className="pg__af-panel">
        <Search key={state.search} value={state.search} commit={search=>commit({...state,search})}/>
        <button type="button" onClick={()=>commit(emptyAdvancedFilters)}>Сбросить все фильтры</button>
        <input type="search" placeholder="Поиск колонок" aria-label="Поиск колонок фильтра" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Колонка фильтра" value={column?.id??''} onChange={e=>setId(e.target.value)}>
            {!column&&<option value="">Нет колонок</option>}
            {filtered.map(c=><option key={c.id} value={c.id}>{c.label}{c.hidden?' (скрыта)':''}{activeAdvancedFilter(state.filters.find(f=>f.columnId===c.id))?' •':''}</option>)}
        </select>
        {column&&<Editor key={column.id} ctx={ctx} state={state} column={column} commit={commit}/>}
    </div>;
}
export function createAdvancedFilteringModule(options:AdvancedFilteringOptions={}){
    let fallback=options.initialState?readAdvancedFilters(options.initialState):emptyAdvancedFilters;
    const controlled=options.state!==undefined?readAdvancedFilters(options.state):undefined;
    if(options.storageKey&&controlled===undefined)try{const saved=typeof localStorage!=='undefined'?localStorage.getItem(options.storageKey):null;if(saved)fallback=readAdvancedFilters(JSON.parse(saved));}catch{/* invalid/unavailable storage */}
    const read=<T,P>(ctx:ModuleContext<T,P>)=>controlled??ctx.getState(fallback);
    const change=<T,P>(ctx:ModuleContext<T,P>,next:AdvancedFilterState)=>{
        if(controlled===undefined){
            ctx.updateState(fallback,()=>next);
            if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(error){options.onStorageError?.(error);}
        }
        options.onChange?.(next);
    };
    const open=<T,P>(ctx:InteractionContext<T,P>,value:OpenFilter)=>ctx.updateInteractionState<OpenFilter>(OPEN,null,()=>value);
    return Object.freeze({
        preset<T,P>(ctx:InteractionContext<T,P>){return versionedPreset(read(ctx),readAdvancedFilters,next=>change(ctx,next),controlled!==undefined&&!options.onChange);},
        id:'advanced-filtering',showFilters:true,readQueryState:(slot:unknown)=>controlled??slot??fallback,
        filterRows<T,P>(ctx:ModuleContext<T,P>){return filterAdvancedRows(ctx.rows,ctx.sourceColumns,read(ctx));},
        decorateInteractionColumns<T,P>(columns:readonly ResolvedGridColumn<T,P>[],ctx:InteractionContext<T,P>){
            const state=read(ctx),byId=new Map(state.filters.map(f=>[f.columnId,f]));
            return columns.map(c=>{
                if(!c.getValue||c.filterable===false)return c;
                const f=byId.get(c.id),active=activeAdvancedFilter(f);
                const position=ctx.getInteractionState<OpenFilter>(OPEN,null);
                return {...c,filterContent:<div className="pg__af-quick-filter">
                    <input type="text" aria-label={'Быстрый фильтр: '+c.label} value={f?.quick??''}
                        onChange={e=>change(ctx,replaceAdvancedFilter(state,{...(f??defaultAdvancedFilter(c.id)),quick:e.target.value}))}
                        onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/>
                    <button type="button" className="pg__af-trigger" data-pg-af-column={c.id}
                        aria-label={'Расширенный фильтр: '+c.label} title="Расширенный фильтр" aria-pressed={active}
                        aria-haspopup="dialog" aria-expanded={position?.columnId===c.id} onClick={e=>{
                            open(ctx,position?.columnId===c.id?null:{columnId:c.id,anchor:e.currentTarget});
                        }}><GridIcon name="filter"/></button>
                </div>};
            });
        },
        renderInteraction<T,P>(ctx:InteractionContext<T,P>){
            const position=ctx.getInteractionState<OpenFilter>(OPEN,null),column=position&&columnsOf(ctx).find(c=>c.id===position.columnId);
            return position&&column?<Dialog key={column.id} ctx={ctx} state={read(ctx)} column={column} commit={next=>change(ctx,next)} close={()=>open(ctx,null)} position={position}/>:null;
        },
        renderToolbar<T,P>(ctx:ModuleContext<T,P>){
            const state=read(ctx);
            return options.showSearch===false?null:<Search key={state.search} value={state.search} commit={search=>change(ctx,{...state,search})}/>;
        },
        settingsTabs<T,P>(ctx:InteractionContext<T,P>){return [{id:'filters',label:'Фильтры',render:()=> <SettingsPanel ctx={ctx} state={read(ctx)} commit={next=>change(ctx,next)}/>}];},
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>,target:GridMenuTarget){
            const state=read(ctx),col=target.kind==='table'?undefined:columnsOf(ctx).find(c=>c.id===target.columnId);
            const row=target.kind==='cell'?ctx.rows[ctx.rowIndex.get(target.rowId)??-1]:undefined;
            return [
                ...(col?[{id:'open',group:'Данные',label:'Настроить фильтр',run:()=>open(ctx,{columnId:col.id,anchor:Array.from(ctx.getTable()?.getElement()?.querySelectorAll<HTMLButtonElement>('.pg__af-trigger')??[]).find(el=>el.dataset.pgAfColumn===col.id)})},
                    {id:'clear-one',group:'Данные',label:'Сбросить фильтр столбца',disabled:!state.filters.some(f=>f.columnId===col.id),run:()=>change(ctx,replaceAdvancedFilter(state,defaultAdvancedFilter(col.id)))}]:[]),
                ...(col&&row!==undefined?[{id:'exact',group:'Данные',label:'Фильтр по значению ячейки',run:()=>change(ctx,replaceAdvancedFilter(state,{...defaultAdvancedFilter(col.id),selectedKeys:[valueKey(col.getValue!(row))]}))}]:[]),
                {id:'clear',group:'Данные',label:'Сбросить фильтры',disabled:!state.filters.length&&!state.search,run:()=>change(ctx,emptyAdvancedFilters)},
            ];
        },
    });
}
export const AdvancedFilteringModule=createAdvancedFilteringModule();
