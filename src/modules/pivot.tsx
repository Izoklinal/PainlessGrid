import { versionedPreset } from '../modular/presetContract.js';
import { useMemo, useState } from 'react';
import { VirtualTable } from '../VirtualTable.js';
import type { VirtualColumn } from '../types.js';
import type { GridValue } from '../gridModel.js';
import { AGGREGATES } from '../gridModel.js';
import { valueText } from '../engine/values.js';
import { downloadXlsx } from '../xlsx.js';
import { buildModularPivot, defaultPivotLimits, emptyPivot, modularPivotHeaders, modularPivotValues, readPivotState, sortModularPivot } from '../engine/modularPivot.js';
import type { PivotState } from '../engine/modularPivot.js';
import type { PivotLimits, PivotRow } from '../engine/pivot.js';
import type { InteractionContext } from '../modular/types.js';
import { openChart } from '../modular/chartBridge.js';
import './pivot.css';

export { buildModularPivot, defaultPivotLimits, emptyPivot, modularPivotHeaders, modularPivotValues, readPivotState };
export type { PivotState, PivotLimits };
export interface PivotOptions {
    initialState?:Partial<PivotState>;
    state?:PivotState;
    onChange?:(state:PivotState)=>void;
    storageKey?:string;
    onStorageError?:(error:unknown)=>void;
    filename?:string;
    /** Maximum output dimensions. Both margins count against maxCells. */
    limits?:Readonly<PivotLimits>;
}
const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:4});
const labels:Record<PivotState['aggregate'],string>={default:'По правилам колонки',sum:'Сумма',avg:'Среднее',min:'Минимум',max:'Максимум',count:'Количество',distinct:'Уникальные',median:'Медиана',weightedAvg:'Взвешенное среднее'};
const getId=(r:PivotRow)=>r.key;
const format=(v:GridValue)=>v==null?'—':typeof v==='number'?number.format(v):valueText(v);

function PivotPanel<T,P>({ctx,state,change,options}:{ctx:InteractionContext<T,P>;state:PivotState;change:(next:PivotState)=>void;options:PivotOptions}){
    const [exportError,setExportError]=useState('');
    const fields=ctx.sourceColumns.filter(c=>c.getValue||c.getTotal);
    const label=(id:string)=>fields.find(c=>c.id===id)?.label??id;
    const update=(patch:Partial<PivotState>)=>{setExportError('');change({...state,...patch});};
    const limits=options.limits??defaultPivotLimits;
    const {row,column,value,aggregate,weight}=state;
    const result=useMemo(()=>{
        if(!row||!column||!value)return null;
        if(aggregate==='weightedAvg'&&!weight)return null;
        try{return buildModularPivot(ctx.rows,ctx.sourceColumns,{...emptyPivot,row,column,value,aggregate,weight},limits);}
        catch(error){return error instanceof Error?error:new Error(String(error));}
    },[ctx.rows,ctx.sourceColumns,row,column,value,aggregate,weight,limits]);
    const data=useMemo(()=>result instanceof Error||!result?null:sortModularPivot(result,state),[result,state.sortBy,state.direction]);
    const metric=ctx.columns.find(c=>c.id===state.value)??ctx.sourceColumns.find(c=>c.id===state.value);
    const showValue=state.aggregate==='count'||state.aggregate==='distinct'?format:metric?.formatValue??format;
    const preview=useMemo<VirtualColumn<PivotRow>[]>(()=>data?[
        {id:'label',header:label(state.row),width:150,pin:'left',align:'left',renderCell:({row})=>row.label},
        ...data.headers.map((h):VirtualColumn<PivotRow>=>({id:'column:'+h.key,header:h.label,width:124,align:'right',renderCell:({row})=>showValue(row.values.get(h.key))})),
        ...(state.showRowTotals?[{id:'total',header:'Итого',width:122,align:'right',pin:'right',renderCell:({row}:{row:PivotRow})=>showValue(row.total)} as VirtualColumn<PivotRow>]:[]),
    ]:[],[data,state.row,state.showRowTotals,ctx.sourceColumns,showValue]);
    function field(key:'row'|'column'|'value'|'weight',title:string){
        const eligible=fields.filter(c=>key==='value'?c.getValue||state.aggregate==='default'&&c.getTotal:c.getValue&&(key==='weight'||c.groupable!==false));
        const exists=eligible.some(c=>c.id===state[key]);
        return <label className="pg__pivot-field">{title}<select aria-label={title} value={state[key]} onChange={e=>update({[key]:e.target.value,...(key==='row'||key==='column'?{sortBy:''}:{})})}>
            <option value="">Выберите колонку…</option>
            {state[key]&&!exists&&<option value={state[key]} disabled>Недоступно: {state[key]}</option>}
            {eligible.map(c=><option key={c.id} value={c.id} disabled={key==='row'?c.id===state.column:key==='column'?c.id===state.row:false}>{c.label??c.id}</option>)}
        </select></label>;
    }
    const selectedSort=state.sortBy==='label'||state.sortBy==='total'||data?.headers.some(h=>'column:'+h.key===state.sortBy)?state.sortBy:'';
    return <div className="pg__pivot-panel">
        <h3>Сводная таблица</h3>
        <div className="pg__pivot-fields">
            {field('row','Строки')}{field('column','Столбцы')}{field('value','Показатель')}
            <label className="pg__pivot-field">Вычисление<select aria-label="Вычисление" value={state.aggregate} onChange={e=>update({aggregate:e.target.value as PivotState['aggregate']})}>
                <option value="default">{labels.default}</option>{AGGREGATES.map(a=><option key={a} value={a}>{labels[a]}</option>)}
            </select></label>
            {state.aggregate==='weightedAvg'&&field('weight','Колонка весов')}
        </div>
        <div className="pg__pivot-actions">
            <button type="button" disabled={!state.row||!state.column} onClick={()=>update({row:state.column,column:state.row,sortBy:''})}>Поменять оси</button>
            <button type="button" onClick={()=>{setExportError('');change({...emptyPivot});}}>Сбросить сводную</button>
        </div>
        <div className="pg__pivot-actions">
            <label><input type="checkbox" checked={state.showRowTotals} onChange={e=>update({showRowTotals:e.target.checked})}/> Итоги по строкам</label>
            <label><input type="checkbox" checked={state.showColumnTotals} onChange={e=>update({showColumnTotals:e.target.checked})}/> Итоги по столбцам</label>
        </div>
        {result instanceof Error?<p role="alert">{result.message}</p>:data?<>
            <div className="pg__pivot-sort">
                <label className="pg__pivot-field">Сортировка строк<select aria-label="Сортировка сводной" value={selectedSort} onChange={e=>update({sortBy:e.target.value})}>
                    <option value="">Исходный порядок</option><option value="label">Название</option><option value="total">Итого</option>
                    {data.headers.map(h=><option key={h.key} value={'column:'+h.key}>{h.label}</option>)}
                </select></label>
                <label className="pg__pivot-field">Направление<select aria-label="Направление сортировки сводной" disabled={!selectedSort} value={state.direction} onChange={e=>update({direction:e.target.value as PivotState['direction']})}><option value="asc">По возрастанию</option><option value="desc">По убыванию</option></select></label>
            </div>
            <VirtualTable rows={data.rows} columns={preview} getRowId={getId} rowHeight={32} headerHeight={32} style={{height:260}}
                ariaLabel="Сводная таблица" emptyState="Нет совпадений"
                summary={state.showColumnTotals?{height:32,renderCell:c=>c.id==='label'?'Итого':showValue(c.id==='total'?data.totals.total:data.totals.values.get(c.id.slice(7)))}:undefined}/>
            <div className="pg__pivot-actions pg__pivot-footer">
                <span>Записей: {number.format(ctx.rows.length)} · Строк: {number.format(data.rows.length)} · Столбцов: {number.format(data.headers.length)}</span>
                {ctx.hasModule('charts')&&<button type="button" disabled={!data.rows.length} onClick={()=>openChart(ctx,'pivot',{rowCount:data.rows.length,columnCount:data.headers.length,rowLabel:i=>data.rows[i].label,columnLabel:i=>data.headers[i].label,rowKey:i=>data.rows[i].key,columnKey:i=>data.headers[i].key,value:(i,j)=>data.rows[i].values.get(data.headers[j].key)})}>Построить график</button>}
                <button type="button" disabled={!data.rows.length} onClick={()=>{
                    try{downloadXlsx(options.filename??'pivot.xlsx',modularPivotHeaders(data,state,label(state.row)),modularPivotValues(data,state));setExportError('');}
                    catch(e){setExportError(e instanceof Error?e.message:String(e));}
                }}>Скачать сводную XLSX</button>
            </div>
        </>:<p className="pg__pivot-muted">Выберите поля строк, столбцов и показатель{state.aggregate==='weightedAvg'?' и колонку весов':''}.</p>}
        {exportError&&<p role="alert">{exportError}</p>}
        <p className="pg__pivot-muted">Сводная учитывает текущие фильтры и вычисляемые колонки. Сворачивание групп и скрытие столбцов не меняют исходную выборку.</p>
    </div>;
}

export function createPivotModule(options:PivotOptions={}){
    let fallback=readPivotState({...emptyPivot,...options.initialState});
    if(options.storageKey)try{const saved=typeof localStorage==='undefined'?null:localStorage.getItem(options.storageKey);if(saved)fallback=readPivotState(JSON.parse(saved));}catch{/* defaults */}
    const read=<T,P>(ctx:InteractionContext<T,P>)=>options.state??ctx.getInteractionState('pg.pivot.state',fallback);
    const change=<T,P>(ctx:InteractionContext<T,P>,next:PivotState)=>{
        if(options.state===undefined){
            ctx.updateInteractionState('pg.pivot.state',fallback,()=>next);
            if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(e){options.onStorageError?.(e);}
        }
        options.onChange?.(next);
    };
    return Object.freeze({
        preset<T,P>(ctx:InteractionContext<T,P>){return versionedPreset(read(ctx),readPivotState,next=>change(ctx,next),options.state!==undefined&&!options.onChange);},
        id:'pivot',requiresUI:['settings'] as const,
        optional:['formulas','analytics','filtering','advanced-filtering','editing','formatting'] as const,
        settingsTabs<T,P>(ctx:InteractionContext<T,P>){return [{id:'pivot',label:'Сводная',render:()=> <PivotPanel ctx={ctx} state={read(ctx)} change={s=>change(ctx,s)} options={options}/>}];},
    });
}
export const PivotModule=/* @__PURE__ */ createPivotModule();
