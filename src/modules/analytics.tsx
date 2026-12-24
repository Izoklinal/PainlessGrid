import { versionedPreset } from '../modular/presetContract.js';
import type { GridTableOptions, InteractionContext, ModuleContext, GridPresentation } from '../modular/types.js';
import { AGGREGATES, columnTotals } from '../gridModel.js';
import type { Aggregate, ColumnOverride, GridValue, SortRule } from '../gridModel.js';
import { groupedLayout, groupColumns } from '../engine/groups.js';
import { valueText } from '../engine/values.js';
import './analytics.css';

import { emptyAnalytics, readAnalyticsState } from '../engine/modularAnalytics.js';
import type { AnalyticsState } from '../engine/modularAnalytics.js';
export { emptyAnalytics, readAnalyticsState };
export type { AnalyticsState };
export interface AnalyticsOptions {
    /** Permit programmatic state without a settings/menu host. */
    headless?:boolean;
    initialState?: Partial<AnalyticsState>;
    storageKey?:string;
    state?:AnalyticsState;
    onChange?:(state:AnalyticsState)=>void;
    onStorageError?:(error:unknown)=>void;
}
const aggregateLabels:Record<Aggregate,string>={sum:'Сумма',avg:'Среднее',min:'Минимум',max:'Максимум',count:'Количество',distinct:'Уникальные',median:'Медиана',weightedAvg:'Взвешенное среднее'};
const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:4});
function AnalyticsPanel<T,P>({ctx,state,change}:{ctx:InteractionContext<T,P>;state:AnalyticsState;change:(next:AnalyticsState)=>void}){
    const available=ctx.sourceColumns.filter(c=>c.getValue&&c.groupable!==false);
    const levels=groupColumns<T,import('../modular/types.js').ResolvedGridColumn<T,P>>(ctx.sourceColumns,state.groupBy);
    return <div className="pg__settings-fields"><h3>Итоги и группировка</h3>
        <label className="pg__settings-toggle">Строка итогов<input type="checkbox" checked={state.showTotals} onChange={e=>change({...state,showTotals:e.target.checked})}/></label>
        <label className="pg__settings-toggle">Итоги групп<input type="checkbox" checked={state.showGroupTotals} onChange={e=>change({...state,showGroupTotals:e.target.checked,groupTotalOverrides:[]})}/></label>
        <h3>Уровни группировки</h3>
        {levels.map((c,i)=><div className="pg__analytics-option" key={c.id}><span>{c.label}</span>
            <button type="button" aria-label={'Поднять группу: '+c.label} disabled={i===0} onClick={()=>{const ids=levels.map(c=>c.id);[ids[i-1],ids[i]]=[ids[i],ids[i-1]];change({...state,groupBy:ids,exceptions:[],groupTotalOverrides:[]});}}>↑</button>
            <button type="button" aria-label={'Удалить группу: '+c.label} onClick={()=>change({...state,groupBy:state.groupBy.filter(id=>id!==c.id),exceptions:[],groupTotalOverrides:[]})}>×</button></div>)}
        <select aria-label="Добавить группировку" value="" onChange={e=>{if(e.target.value)change({...state,groupBy:[...levels.map(c=>c.id),e.target.value],exceptions:[],groupTotalOverrides:[]});}}><option value="">Добавить колонку</option>{available.filter(c=>!state.groupBy.includes(c.id)).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select>
        <h3>Агрегации</h3>
        {ctx.sourceColumns.filter(c=>c.getValue||c.getTotal).map(c=>{
            const override=state.aggregates.find(a=>a.columnId===c.id);
            const update=(a:AnalyticsState['aggregates'][number]|null)=>change({...state,aggregates:[...state.aggregates.filter(x=>x.columnId!==c.id),...(a?[a]:[])]});
            return <div key={c.id} className="pg__analytics-aggregate"><label><span>{c.label}</span><select aria-label={'Агрегация: '+c.label} value={override?String(override.aggregate):'default'} onChange={e=>update(e.target.value==='default'?null:{columnId:c.id,aggregate:e.target.value==='false'?false:e.target.value as Aggregate,...(e.target.value==='weightedAvg'?{weightColumnId:override?.weightColumnId??c.weightColumnId}: {})})}>
            <option value="default">По умолчанию</option><option value="false">Не считать</option>{AGGREGATES.map(a=><option key={a} value={a}>{aggregateLabels[a]}</option>)}</select></label>
            {(override?.aggregate==='weightedAvg'||(!override&&c.aggregate==='weightedAvg'))&&<select aria-label={'Вес: '+c.label} value={override?.weightColumnId??c.weightColumnId??''} onChange={e=>update({columnId:c.id,aggregate:'weightedAvg',weightColumnId:e.target.value})}><option value="">Выберите вес</option>{ctx.sourceColumns.filter(x=>x.getValue).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select>}</div>;
        })}
        <button type="button" onClick={()=>change(emptyAnalytics)}>Сбросить итоги и группировку</button>
    </div>;
}

export function createAnalyticsModule(options:AnalyticsOptions={}){
    let fallback=readAnalyticsState({...emptyAnalytics,...options.initialState});
    if(options.storageKey)try{const saved=typeof localStorage==='undefined'?null:localStorage.getItem(options.storageKey);if(saved)fallback=readAnalyticsState(JSON.parse(saved));}catch{/* defaults */}
    const read=<T,P>(ctx:ModuleContext<T,P>)=>options.state??ctx.getState(fallback);
    const change=<T,P>(ctx:ModuleContext<T,P>,next:AnalyticsState)=>{
        if(options.state===undefined){
            ctx.updateState(fallback,()=>next);
            if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(e){options.onStorageError?.(e);}
        }
        options.onChange?.(next);
    };
    return Object.freeze({
        preset<T,P>(ctx:InteractionContext<T,P>){return versionedPreset(read(ctx),readAnalyticsState,next=>change(ctx,next),options.state!==undefined&&!options.onChange);},
        id:'analytics',
        requiresUI: ['settings','context-menu'] as const,
        headless: options.headless===true,
        optional: ['sorting','formatting','range-selection','keyboard','clipboard'] as const,
        buildRowPresentation<T,P>(ctx:ModuleContext<T,P>,table:GridTableOptions<T,P>):GridPresentation<T,P>|undefined {
            const state=read(ctx),levels=groupColumns<T,import('../modular/types.js').ResolvedGridColumn<T,P>>(ctx.sourceColumns,state.groupBy);
            if(!state.showTotals&&!levels.length)return undefined;
            const values=new Map<string,ReadonlyMap<string,GridValue>>();
            const labels=new Map<string,{columnId:string;label:string}>();
            const overrides=Object.fromEntries(state.aggregates.map(a=>[a.columnId,{aggregate:a.aggregate,weightColumnId:a.weightColumnId}])) as Record<string,ColumnOverride>;
            const rules=ctx.getModuleState<readonly SortRule[]>('sorting',[]).filter(r=>ctx.sourceColumns.some(c=>c.id===r.columnId&&c.sortable!==false));
            const shown=ctx.columns.filter(c=>!c.hidden);
            const ordered=[...shown.filter(c=>c.pin==='left'),...shown.filter(c=>!c.pin),...shown.filter(c=>c.pin==='right')];
            const byId=new Map(ctx.columns.map(c=>[c.id,c]));
            function summary(id:string,rows:readonly T[],label:string){
                const result=columnTotals(rows,ctx.sourceColumns,overrides,ctx.sourceColumns);
                const labelColumn=ordered.find(c=>!result.has(c.id))??ordered[0];
                if(labelColumn&&!result.has(labelColumn.id))result.set(labelColumn.id,label);
                else if(labelColumn)labels.set(id,{columnId:labelColumn.id,label});
                values.set(id,result);
            }
            const render=(id:string,columnId:string)=>{
                const v=values.get(id)?.get(columnId),c=byId.get(columnId);
                if(v===undefined||v===null)return null;
                const content=typeof v==='number'?(c?.formatValue?.(v)??number.format(v)):valueText(v);
                const label=labels.get(id);return label?.columnId===columnId?<span title={label.label}>{label.label}: {content}</span>:content;
            };
            const totalId='overall';
            if(state.showTotals)summary(totalId,ctx.rows,'Итого');
            const totalOverrides=new Map(state.groupTotalOverrides.map(x=>[x.id,x.enabled]));
            const enabled=(id:string)=>totalOverrides.get(id)??state.showGroupTotals;
            const toggle=(id:string)=>change(ctx,{...state,exceptions:state.exceptions.includes(id)?state.exceptions.filter(x=>x!==id):[...state.exceptions,id]});
            const toggleTotal=(id:string)=>change(ctx,{...state,groupTotalOverrides:[...state.groupTotalOverrides.filter(x=>x.id!==id),...(!enabled(id)===state.showGroupTotals?[]:[{id,enabled:!enabled(id)}])]});
            // Only requested aggregate sort columns are evaluated, once per group.
            const sortCache=new Map<string,ReadonlyMap<string,GridValue>>();
            const height=table.rowHeight??32;
            const layout=levels.length?groupedLayout({rows:ctx.rows,getRowId:ctx.getRowId,expandedIds:new Set(),rowHeight:height},levels,{collapsed:state.collapsed,exceptions:new Set(state.exceptions)},()=>[],
                (members,g)=>{if(!enabled(g.id))return [];summary(JSON.stringify([g.id,'total']),members,'Итого: '+g.label);return [{id:'total',height:typeof height==='number'?height:32}];},
                {rules,getValue:(members,g,id)=>{
                    let totals=sortCache.get(g.id);
                    if(!totals){totals=columnTotals(members,ctx.sourceColumns.filter(c=>rules.some(r=>r.columnId===c.id)),overrides,ctx.sourceColumns);sortCache.set(g.id,totals);}
                    return totals.get(id);
                }}).layout:undefined;
            return {values,...(layout?{rowLayout:layout}:{}),summaryRows:state.showTotals?[{id:totalId,height:typeof height==='number'?height:32,renderCell:c=>render(totalId,c.id)}]:[],
                renderGroupSummaryCell:(g,c)=>render(g.id,c.id),
                renderGroupRow:g=><div className="pg__analytics-group" style={{paddingInlineStart:8+g.depth*16}}>
                    <button type="button" aria-label={(g.expanded?'Свернуть: ':'Раскрыть: ')+g.label} aria-expanded={g.expanded} onClick={()=>toggle(g.id)}>{g.expanded?'▾':'▸'}</button>
                    <span>{g.label} ({number.format(g.count)})</span>
                    <button type="button" aria-label={(enabled(g.id)?'Скрыть итог: ':'Показать итог: ')+g.label} aria-pressed={enabled(g.id)} onClick={()=>toggleTotal(g.id)}>Σ</button>
                </div>};
        },
        settingsTabs<T,P>(ctx:InteractionContext<T,P>){return [{id:'analytics',label:'Итоги и группировка',render:()=> <AnalyticsPanel ctx={ctx} state={read(ctx)} change={next=>change(ctx,next)}/>}];},
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>,target:import('../modular/types.js').GridMenuTarget){
            const s=read(ctx),c=target.kind==='table'?undefined:ctx.sourceColumns.find(c=>c.id===target.columnId&&c.getValue&&c.groupable!==false);
            const grouped=s.groupBy.length>0;
            return [
                {id:'total',group:'Таблица',label:'Строка итогов',checked:s.showTotals,run:()=>change(ctx,{...s,showTotals:!s.showTotals})},
                ...(c?[{id:'by',group:'Группа',label:'Группировать по столбцу',checked:s.groupBy.includes(c.id),run:()=>change(ctx,{...s,groupBy:s.groupBy.includes(c.id)?s.groupBy.filter(id=>id!==c.id):[...s.groupBy,c.id],exceptions:[],groupTotalOverrides:[]})}]:[]),
                {id:'collapse',group:'Группа',label:'Свернуть все группы',disabled:!grouped,run:()=>change(ctx,{...s,collapsed:true,exceptions:[]})},
                {id:'expand',group:'Группа',label:'Раскрыть все группы',disabled:!grouped,run:()=>change(ctx,{...s,collapsed:false,exceptions:[]})},
                {id:'hide',group:'Группа',label:'Скрыть все итоги',disabled:!grouped,run:()=>change(ctx,{...s,showGroupTotals:false,groupTotalOverrides:[]})},
                {id:'show',group:'Группа',label:'Показать все итоги',disabled:!grouped,run:()=>change(ctx,{...s,showGroupTotals:true,groupTotalOverrides:[]})},
                {id:'clear',group:'Группа',label:'Сбросить группировку',disabled:!grouped,run:()=>change(ctx,{...s,groupBy:[],exceptions:[],groupTotalOverrides:[]})},
            ];
        },
    });
}
export const AnalyticsModule=createAnalyticsModule();
