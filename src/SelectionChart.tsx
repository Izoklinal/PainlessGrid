import { useMemo, useState } from 'react';
import { bounds } from './gridModel.js';
import type { DataColumn, Selection } from './gridModel.js';
import { GridDialog } from './GridSettings.js';
import { buildChartSeries, SERIES_PAGE_SIZE } from './engine/chart.js';

const fmt = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const axis = new Intl.NumberFormat('ru-RU',{notation:'compact',maximumFractionDigits:1});

export function SelectionChart<T>({ rows, columns, selection, close }: {
    rows: readonly T[]; columns: readonly (DataColumn<T> & { label:string })[];
    selection: Selection; close:()=>void;
}) {
    const { r0,r1,c0,c1 } = bounds(selection);
    const [type,setType] = useState('line');
    const [direction,setDirection] = useState(r0===r1?'row':'column');
    const [mode,setMode] = useState('single');
    const [page,setPage] = useState(0);
    const [hidden,setHidden] = useState<ReadonlySet<number>>(()=>new Set());
    const byRow = direction==='row';
    const [index,setIndex] = useState(byRow?r0:c0);
    const [labelId,setLabelId] = useState('');
    const first=byRow?r0:c0, last=byRow?r1:c1, seriesCount=last-first+1;
    const comparing=mode==='compare';
    const start=first+page*SERIES_PAGE_SIZE, end=Math.min(last,start+SERIES_PAGE_SIZE-1);
    const visibleIndexes=useMemo(()=>comparing
        ? Array.from({length:Math.max(0,end-start+1)},(_,i)=>start+i)
        : [index], [comparing,index,start,end]);
    const chart = useMemo(()=>buildChartSeries(rows,columns,selection,byRow,visibleIndexes,labelId),
        [rows,columns,selection,byRow,visibleIndexes,labelId]);
    const series=chart.series.filter(s=>!comparing||!hidden.has(s.index));
    const {min,max,sum,numeric}=useMemo(()=>{
        // For hidden series recompute the full-resolution extrema as well, not just sampled points.
        if(!comparing||!hidden.size) return chart;
        return buildChartSeries(rows,columns,selection,byRow,visibleIndexes.filter(i=>!hidden.has(i)),labelId);
    },[chart,comparing,hidden,rows,columns,selection,byRow,visibleIndexes,labelId]);
    const count=chart.count;
    const bottom=Math.min(0,numeric?min:0), top=Math.max(0,numeric?max:0), range=top-bottom || 1;
    const x=(i:number)=>80+600*(i+.5)/count;
    const y=(v:number)=>264-224*(v-bottom)/range;
    const points=series[0]?.points??[];
    const groupWidth=Math.max(1,Math.min(46,390/Math.max(1,points.length)));
    const width=groupWidth/Math.max(1,series.length);
    const steps=Array.from({length:5},(_,i)=>bottom+range*i/4);
    return <GridDialog title="График по выделению" onClose={close}>
        <div className="dg__settings-main">
            <div className="dg__settings-grid">
                <label className="dg__field">Режим<select aria-label="Режим" value={mode} onChange={e=>{
                    setMode(e.target.value); setPage(0);setHidden(new Set());
                }}><option value="single">Один ряд</option><option value="compare">Сравнение</option></select></label>
                <label className="dg__field">Тип графика<select value={type} onChange={e=>setType(e.target.value)}>
                    <option value="line">Линия</option><option value="bar">Столбцы</option></select></label>
                <label className="dg__field">Данные<select aria-label="Данные" value={direction} onChange={e=>{
                    setDirection(e.target.value); setIndex(e.target.value==='row'?r0:c0);setPage(0);setHidden(new Set());
                }}><option value="row">По строке</option><option value="column">По колонке</option></select></label>
                {!comparing && (byRow ? <label className="dg__field">Номер строки<input type="number" min={r0+1} max={r1+1} value={index+1}
                    onChange={e=>setIndex(Math.max(r0,Math.min(r1,Math.trunc(Number(e.target.value))-1)))}/></label>
                    : <label className="dg__field">Показатель<select value={index} onChange={e=>setIndex(Number(e.target.value))}>
                        {columns.slice(c0,c1+1).map((c,i)=><option key={c.id} value={i+c0}>{c.label}</option>)}</select></label>)}
                {(!byRow||comparing) && <label className="dg__field">{byRow?'Названия рядов':'Подписи'}<select aria-label={byRow?'Названия рядов':'Подписи'} value={labelId} onChange={e=>setLabelId(e.target.value)}>
                    <option value="">Номер строки</option>{columns.filter(c=>c.getValue).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>}
            </div>
            {comparing && <>
                {seriesCount>SERIES_PAGE_SIZE && <div className="dg__chart-pages">
                    <button type="button" disabled={page===0} onClick={()=>{setPage(p=>p-1);setHidden(new Set());}}>Назад</button>
                    <span>Ряды {start-first+1}–{end-first+1} из {seriesCount}</span>
                    <button type="button" disabled={end===last} onClick={()=>{setPage(p=>p+1);setHidden(new Set());}}>Далее</button>
                </div>}
                <div className="dg__chart-legend" aria-label="Ряды графика">
                    {chart.series.map(s=><button type="button" key={s.index} aria-pressed={!hidden.has(s.index)}
                        title={s.label+(s.numeric?'':' · Нет числовых значений')} onClick={()=>setHidden(previous=>{
                            const next=new Set(previous);if(!next.delete(s.index))next.add(s.index);return next;
                        })}><span className="dg__chart-swatch" style={{background:s.color}}/><span>{s.label}</span>
                        {!s.numeric && <small>—</small>}</button>)}
                </div>
            </>}
            {numeric ? <>
                {comparing && <div className="dg__muted">Статистика отображаемых рядов</div>}
                <div className="dg__chart-stats">
                    {[['Сумма',sum],['Среднее',sum/numeric],['Минимум',min],['Максимум',max]].map(([label,v])=>
                        <div key={label}><small>{label}</small><strong>{fmt.format(Number(v))}</strong></div>)}
                </div>
                <svg role="img" aria-label="График выделенных значений" viewBox="0 0 720 320" width="100%" className="dg__selection-chart">
                    {steps.map((v,i)=><g key={i}><line x1="80" x2="680" y1={y(v)} y2={y(v)} stroke="var(--dg-border)" />
                        <text x="72" y={y(v)+4} textAnchor="end">{axis.format(v)}</text></g>)}
                    <line x1="80" x2="680" y1={y(0)} y2={y(0)} stroke="var(--dg-muted)"/>
                    {series.map((s,si)=>{
                        const color=comparing?s.color:'var(--dg-accent)';
                        return <g key={s.index} data-chart-series={s.index}>
                            {type==='line' && <path d={s.points.map((p,i)=>p.value===null?'':(s.points[i-1]?.value==null?'M':'L')+x(p.index)+' '+y(p.value)).join(' ')}
                                fill="none" stroke={color} strokeWidth="2"/>}
                            {s.points.map(p=>p.value!==null && <g key={p.index} fill={!comparing&&p.value<0?'#d34850':color}>
                                <title>{s.label} · {p.label} · {fmt.format(p.value)}</title>
                                {type==='line'?<circle cx={x(p.index)} cy={y(p.value)} r={points.length>100?1.8:3.5}/>:
                                    <rect x={x(p.index)-groupWidth/2+si*width} y={Math.min(y(p.value),y(0))} width={width*.92} height={Math.abs(y(p.value)-y(0))} rx="1"/>}
                            </g>)}
                        </g>;
                    })}
                    {points.map((p,i)=>i%Math.max(1,Math.ceil(points.length/6))===0 && <text key={p.index} x={x(p.index)} y="288" textAnchor="middle">{p.label.length>12?p.label.slice(0,11)+'…':p.label}</text>)}
                </svg>
                {points.length<count && <p className="dg__muted">На графике выборка из {points.length} точек на ряд. Статистика рассчитана по всем {numeric} числам отображаемых рядов.</p>}
            </> : <p>Нет числовых значений в отображаемых рядах. Выберите другой показатель или включите ряд.</p>}
        </div>
    </GridDialog>;
}
