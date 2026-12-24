import { versionedPreset } from '../modular/presetContract.js';
import { useMemo, useRef, useState } from 'react';
import type { InteractionContext, GridMenuTarget } from '../modular/types.js';
import { cellView } from '../modular/cells.js';
import { bounds } from '../engine/selection.js';
import { valueText } from '../engine/values.js';
import { buildMatrixChart, emptyChart, readChartState } from '../engine/modularChart.js';
import type { ChartMatrix, ChartSource, ChartState } from '../engine/modularChart.js';
import { CHART_PIVOT, CHART_REQUEST, openChart } from '../modular/chartBridge.js';
import './charts.css';

export { buildMatrixChart, emptyChart, readChartState };
export type { ChartMatrix, ChartSource, ChartState };
export interface ChartOptions {
    initialState?:Partial<ChartState>;
    state?:ChartState;
    onChange?:(state:ChartState)=>void;
    storageKey?:string;
    onStorageError?:(error:unknown)=>void;
    filename?:string;
}
const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const STATE='pg.charts.state';
function matrixFor<T,P>(ctx:InteractionContext<T,P>,state:ChartState):ChartMatrix|null{
    if(state.source==='pivot')return ctx.getInteractionState<ChartMatrix|null>(CHART_PIVOT,null);
    const fields=ctx.sourceColumns.filter(c=>c.getValue||c.getTotal);
    const labels=fields.find(c=>c.id===state.labelId);
    const rowLabel=(row:T,index:number)=>valueText(labels?.getValue?.(row))||String(ctx.getRowId(row)??index+1);
    const selected=fields.filter(c=>state.valueIds.includes(c.id));
    const groupLabels=new Map<string,string>();
    if(state.source==='groups'||state.source==='selection'){
        const path:string[]=[];
        for(const pos of ctx.presentation?.rowLayout?.positions??[])if('kind' in pos&&pos.kind==='group'){
            path.length=pos.depth;path.push(pos.label);groupLabels.set(JSON.stringify([pos.id,'total']),path.join(' / '));
        }
    }
    if(state.source==='selection'){
        const {columns,range}=cellView(ctx);
        if(!range)return null;
        const {r0,r1,c0,c1}=bounds(range);
        const get=(i:number)=>ctx.presentedCells?.rows[r0+i];
        const summaryLabel=(id:string)=>groupLabels.get(id)??(id==='overall'?'Итого':undefined);
        return {rowCount:r1-r0+1,columnCount:c1-c0+1,
            rowKey:i=>{const r=get(i);return JSON.stringify(r?[r.kind,r.id]:['data',ctx.getRowId(ctx.rows[r0+i])]);},
            columnKey:i=>columns[c0+i].id,
            rowLabel:i=>{const r=get(i);return r?.kind==='summary'?summaryLabel(r.id)??(r.id==='overall'?'Итого':'Итог '+(r0+i+1)):rowLabel(r?.kind==='data'?r.row:ctx.rows[r0+i],r0+i);},
            columnLabel:i=>columns[c0+i].label??columns[c0+i].id,
            value:(i,j)=>{const r=get(i),c=columns[c0+j];return r?.kind==='summary'?ctx.presentation?.values.get(r.id)?.get(c.id):c.getValue?.(r?.kind==='data'?r.row:ctx.rows[r0+i]);}};
    }
    const groupEntries=state.source==='groups'?[...ctx.presentation?.values.entries()??[]].filter(([id])=>id!=='overall'):null;
    return {rowCount:groupEntries?.length??ctx.rows.length,columnCount:selected.length,
        rowKey:i=>groupEntries?groupEntries[i][0]:String(ctx.getRowId(ctx.rows[i])),
        columnKey:i=>selected[i].id,
        rowLabel:i=>groupEntries?(groupLabels.get(groupEntries[i][0])??('Группа '+(i+1))):rowLabel(ctx.rows[i],i),
        columnLabel:i=>selected[i].label??selected[i].id,
        value:(i,j)=>groupEntries?groupEntries[i][1].get(selected[j].id):selected[j].getValue?.(ctx.rows[i])};
}
function ChartPanel<T,P>({ctx,state,change,options}:{ctx:InteractionContext<T,P>;state:ChartState;change:(s:ChartState)=>void;options:ChartOptions}){
    const request=ctx.getInteractionState<ChartSource|null>(CHART_REQUEST,null);
    const source=request??state.source;
    const effective=useMemo(()=>({...state,source}),[state,source]);
    const [page,setPage]=useState(0),[zoom,setZoom]=useState(100),[position,setPosition]=useState(0);
    const [hidden,setHidden]=useState<ReadonlySet<string>>(new Set());
    const svg=useRef<SVGSVGElement>(null);
    const fields=ctx.sourceColumns.filter(c=>c.getValue||c.getTotal);
    const selection=cellView(ctx).state.range;
    const pivot=ctx.getInteractionState<ChartMatrix|null>(CHART_PIVOT,null);
    const matrix=useMemo(()=>matrixFor(ctx,effective),[ctx.rows,ctx.columns,ctx.sourceColumns,ctx.presentedCells,ctx.presentation,selection,pivot,source,state.labelId,state.valueIds]);
    const count=matrix?(effective.direction==='rows'?matrix.columnCount:matrix.rowCount):0;
    const span=Math.max(1,Math.ceil(count*zoom/100)),start=Math.floor(Math.max(0,count-span)*position/100);
    const result=useMemo(()=>matrix&&buildMatrixChart(matrix,effective,page,start,start+span-1,hidden),[matrix,effective,page,start,span,hidden]);
    function update(patch:Partial<ChartState>){
        ctx.updateInteractionState<ChartSource|null>(CHART_REQUEST,null,()=>null);
        change({...effective,...patch});
        if(patch.source||patch.direction||patch.valueIds||patch.labelId!==undefined){setPage(0);setZoom(100);setPosition(0);}
    }
    function download(){
        if(!svg.current)return;
        const clone=svg.current.cloneNode(true) as SVGSVGElement;
        clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
        clone.setAttribute('width','800');clone.setAttribute('height','365');
        const original=svg.current.querySelectorAll('rect,line,text,path,circle');
        clone.querySelectorAll('rect,line,text,path,circle').forEach((el,i)=>{
            const css=getComputedStyle(original[i]);el.setAttribute('fill',css.fill);el.setAttribute('stroke',css.stroke);
        });
        const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'}));
        const a=document.createElement('a');a.href=url;a.download=options.filename??'chart.svg';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    const visible=result?.series.filter(s=>!hidden.has(s.key))??[];
    const bar=state.type==='bar';
    const min=result?.numeric?Math.min(bar?0:Infinity,result.min):0;
    const max=result?.numeric?Math.max(bar?0:-Infinity,result.max):1;
    const left=87,right=775,top=24,bottom=290;
    const x=(i:number)=>left+(right-left)*(i-(result?.from??0)+.5)/Math.max(1,(result?.to??0)-(result?.from??0)+1);
    const y=(v:number)=>bottom-(bottom-top)*(v-min)/(max-min||1)-(max===min?(bottom-top)/2:0);
    const barWidth=Math.min(34,(right-left)/Math.max(1,span)*.82/Math.max(1,visible.length));
    const labelPoints=visible[0]?.points??[];
    const ticks=labelPoints.filter((_,i)=>i===labelPoints.length-1||i%Math.max(1,Math.ceil(labelPoints.length/5))===0);
    return <div className="pg__chart-panel">
        <h3>Графики</h3>
        <div className="pg__chart-fields">
            <label>Источник<select aria-label="Источник графика" value={source} onChange={e=>update({source:e.target.value as ChartSource})}>
                <option value="filtered">Отфильтрованные строки</option>
                {ctx.hasModule('range-selection')||source==='selection'?<option value="selection">Выделенный диапазон</option>:null}
                {ctx.hasModule('analytics')||source==='groups'?<option value="groups">Итоги групп</option>:null}
                {ctx.hasModule('pivot')||source==='pivot'?<option value="pivot">Снимок сводной</option>:null}
            </select></label>
            <label>Тип<select aria-label="Тип графика" value={state.type} onChange={e=>update({type:e.target.value as ChartState['type']})}><option value="line">Линии</option><option value="bar">Столбцы</option><option value="scatter">Точки</option></select></label>
            <label>Серии<select aria-label="Серии графика" value={state.direction} onChange={e=>update({direction:e.target.value as ChartState['direction']})}><option value="columns">По столбцам</option><option value="rows">По строкам</option></select></label>
            {(source==='filtered'||source==='selection')&&<label>Подпись строки<select aria-label="Подпись строки графика" value={state.labelId} onChange={e=>update({labelId:e.target.value})}><option value="">ID строки</option>{fields.map(c=><option key={c.id} value={c.id}>{c.label??c.id}</option>)}</select></label>}
        </div>
        {(source==='filtered'||source==='groups')&&<fieldset className="pg__chart-metrics"><legend>Показатели</legend>{fields.map(c=><label key={c.id}><input type="checkbox" checked={state.valueIds.includes(c.id)} onChange={e=>update({valueIds:e.target.checked?[...state.valueIds,c.id]:state.valueIds.filter(id=>id!==c.id)})}/>{c.label??c.id}</label>)}</fieldset>}
        {source==='groups'&&<p className="pg__chart-muted">Только включённые итоги групп. Вложенные группы могут содержать одни и те же записи.</p>}
        {source==='pivot'&&<p className="pg__chart-muted">Снимок сводной без общих итогов. Для обновления постройте график из вкладки «Сводная» повторно.</p>}
        {!result||!result.seriesCount||!result.count?<p role="status">Нет данных для графика. {source==='selection'?'Выделите ячейки таблицы.':source==='pivot'?'Откройте сводную и нажмите «Построить график».':'Выберите показатели или включите итоги групп.'}</p>:<>
            <div className="pg__chart-tools">
                <label>Масштаб <input aria-label="Масштаб графика" type="range" min="1" max="100" value={zoom} onChange={e=>setZoom(Number(e.target.value))}/>{zoom}%</label>
                <label>Позиция <input aria-label="Позиция графика" type="range" min="0" max="100" disabled={zoom===100} value={position} onChange={e=>setPosition(Number(e.target.value))}/></label>
                <button type="button" onClick={()=>{setZoom(100);setPosition(0);}}>Сбросить масштаб</button>
                <button type="button" disabled={!result.numeric} onClick={download}>Скачать SVG</button>
            </div>
            <svg ref={svg} className="pg__chart-plot" viewBox="0 0 800 365" role="img" aria-label="График данных" fontFamily="system-ui,sans-serif" fontSize="12">
                <rect width="800" height="365" fill="var(--vt-surface,var(--color-surface,#ffffff))"/>
                {Array.from({length:min===max?1:5},(_,i)=>min+(max-min)*i/4).map((v,i)=><g key={i}><line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke="var(--vt-border,var(--color-border,#e1e6ed))"/><text x={left-8} y={y(v)+4} textAnchor="end" fill="var(--vt-text,var(--color-text,#526075))">{fmt.format(v)}</text></g>)}
                {min<0&&max>0&&<line x1={left} x2={right} y1={y(0)} y2={y(0)} stroke="var(--color-text-muted,#8190a3)"/>}
                {ticks.map(p=><text key={p.index} x={x(p.index)} y={bottom+15} transform={`rotate(-25 ${x(p.index)} ${bottom+15})`} textAnchor="end" fill="var(--vt-text,var(--color-text,#526075))"><title>{p.label}</title>{p.label.slice(0,22)}</text>)}
                {visible.map((s,si)=><g key={s.key}>
                    {state.type==='line'&&<path d={s.points.map((p,i)=>p.value===null?'':`${i===0||s.points[i-1].value===null?'M':'L'}${x(p.index)} ${y(p.value)}`).join(' ')} stroke={s.color} strokeWidth="2" fill="none"/>}
                    {s.points.map(p=>p.value===null?null:bar?<rect key={p.index} x={x(p.index)+(si-visible.length/2)*barWidth} y={Math.min(y(p.value),y(0))} width={Math.max(.5,barWidth-1)} height={Math.max(.8,Math.abs(y(p.value)-y(0)))} fill={s.color}><title>{s.label} · {p.label}: {fmt.format(p.value)}</title></rect>:<circle key={p.index} cx={x(p.index)} cy={y(p.value)} r={state.type==='scatter'?3:2} fill={s.color}><title>{s.label} · {p.label}: {fmt.format(p.value)}</title></circle>)}
                </g>)}
                {!result.numeric&&<text x="400" y="160" fill="var(--vt-text,var(--color-text,#526075))" textAnchor="middle">Нет числовых значений</text>}
                {state.legend&&visible.map((s,i)=><g key={s.key} transform={`translate(${12+(i%4)*195} ${322+Math.floor(i/4)*14})`}><rect width="10" height="10" fill={s.color}/><text x="14" y="9" fill="var(--vt-text,var(--color-text,#526075))">{s.label.slice(0,24)}</text></g>)}
            </svg>
            <div className="pg__chart-tools"><span>Точки {result.from+1}–{result.to+1} / {result.count} · Чисел: {result.numeric} {result.step>1&&`· Отрисовка: шаг ${result.step}`}</span>
                <button type="button" disabled={result.page===0} onClick={()=>setPage(result.page-1)}>←</button><span>Серии {result.page+1} / {result.pages}</span><button type="button" disabled={result.page+1>=result.pages} onClick={()=>setPage(result.page+1)}>→</button></div>
            <label><input type="checkbox" checked={state.legend} onChange={e=>update({legend:e.target.checked})}/> Легенда на графике</label>
            <div className="pg__chart-legend">{result.series.map(s=><div key={s.key}><label><input type="checkbox" checked={!hidden.has(s.key)} onChange={e=>setHidden(old=>{const n=new Set(old);if(e.target.checked)n.delete(s.key);else n.add(s.key);return n;})}/>{s.label}</label><input type="color" aria-label={'Цвет: '+s.label} value={s.color} onChange={e=>update({colors:{...state.colors,[s.key]:e.target.value}})}/><small>Σ {fmt.format(s.sum)} · {s.numeric}</small></div>)}</div>
        </>}
        <button type="button" onClick={()=>{update(emptyChart);setHidden(new Set());}}>Сбросить график</button>
    </div>;
}
export function createChartModule(options:ChartOptions={}){
    let fallback=readChartState({...emptyChart,...options.initialState});
    if(options.storageKey)try{const saved=typeof localStorage==='undefined'?null:localStorage.getItem(options.storageKey);if(saved)fallback=readChartState(JSON.parse(saved));}catch{/* defaults */}
    const read=<T,P>(ctx:InteractionContext<T,P>)=>options.state??ctx.getInteractionState(STATE,fallback);
    const change=<T,P>(ctx:InteractionContext<T,P>,next:ChartState)=>{
        if(options.state===undefined){ctx.updateInteractionState(STATE,fallback,()=>next);if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(e){options.onStorageError?.(e);}}
        options.onChange?.(next);
    };
    return Object.freeze({id:'charts',requiresUI:['settings'] as const,optional:['range-selection','analytics','pivot','formulas','filtering','advanced-filtering'] as const,
        preset<T,P>(ctx:InteractionContext<T,P>){return versionedPreset(read(ctx),readChartState,next=>(ctx.updateInteractionState<ChartSource|null>(CHART_REQUEST,null,()=>null),ctx.updateInteractionState<ChartMatrix|null>(CHART_PIVOT,null,()=>null),change(ctx,next)),options.state!==undefined&&!options.onChange);},
        settingsTabs<T,P>(ctx:InteractionContext<T,P>){return [{id:'charts',label:'Графики',render:()=> <ChartPanel ctx={ctx} state={read(ctx)} change={s=>change(ctx,s)} options={options}/> }];},
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>,_target:GridMenuTarget){return [
            {id:'filtered',group:'Графики',label:'График по отфильтрованным данным',run:()=>openChart(ctx,'filtered')},
            ...(ctx.hasModule('range-selection')?[{id:'selection',group:'Графики',label:'График по выделению',disabled:!cellView(ctx).range,run:()=>openChart(ctx,'selection')}]:[])];}
    });
}
export const ChartModule=/* @__PURE__ */ createChartModule();
