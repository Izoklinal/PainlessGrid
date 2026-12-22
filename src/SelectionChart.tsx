import { useMemo, useState } from 'react';
import { bounds, valueText } from './gridModel.js';
import type { DataColumn, Selection } from './gridModel.js';
import { GridDialog } from './GridSettings.js';

const fmt = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const axis = new Intl.NumberFormat('ru-RU',{notation:'compact',maximumFractionDigits:1});
export function SelectionChart<T>({ rows, columns, selection, close }: {
    rows: readonly T[]; columns: readonly (DataColumn<T> & { label:string })[];
    selection: Selection; close:()=>void;
}) {
    const { r0,r1,c0,c1 } = bounds(selection);
    const [type,setType] = useState('line');
    const [direction,setDirection] = useState(r0===r1?'row':'column');
    const byRow = direction==='row';
    const [index,setIndex] = useState(byRow?r0:c0);
    const [labelId,setLabelId] = useState('');
    const { points, count, min, max, sum, numeric } = useMemo(()=>{
        const list: {label:string; value:number|null; index:number}[] = [];
        const readLabel = columns.find(c=>c.id===labelId)?.getValue;
        const count = byRow ? c1-c0+1 : r1-r0+1;
        const step = Math.max(1,Math.ceil(count/400));
        let min=Infinity, max=-Infinity, sum=0, numeric=0;
        for(let i=0;i<count;i++) {
            const row = rows[byRow?index:r0+i], column = columns[byRow?c0+i:index];
            const raw = row === undefined ? undefined : column?.getValue?.(row);
            const value=typeof raw==='number' && Number.isFinite(raw) ? raw : null;
            if(value!==null) { min=Math.min(min,value); max=Math.max(max,value); sum+=value; numeric++; }
            if(i%step===0 || i===count-1) list.push({value,index:i,
                label:byRow?column?.label || '' : (readLabel && row!==undefined ? valueText(readLabel(row)) : String(r0+i+1))});
        }
        return {points:list,count,min,max,sum,numeric};
    },[byRow,columns,rows,index,labelId,r0,r1,c0,c1]);
    const bottom=Math.min(0,min), top=Math.max(0,max), range=top-bottom || 1;
    const x=(i:number)=>80+600*(i+.5)/count;
    const y=(v:number)=>264-224*(v-bottom)/range;
    const width=Math.max(1,Math.min(46,390/points.length));
    const steps=Array.from({length:5},(_,i)=>bottom+range*i/4);
    return <GridDialog title="График по выделению" onClose={close}>
        <div className="dg__settings-main">
            <div className="dg__settings-grid">
                <label className="dg__field">Тип графика<select value={type} onChange={e=>setType(e.target.value)}>
                    <option value="line">Линия</option><option value="bar">Столбцы</option></select></label>
                <label className="dg__field">Данные<select value={direction} onChange={e=>{
                    setDirection(e.target.value); setIndex(e.target.value==='row'?r0:c0);
                }}><option value="row">По строке</option><option value="column">По колонке</option></select></label>
                {byRow ? <label className="dg__field">Номер строки<input type="number" min={r0+1} max={r1+1} value={index+1}
                    onChange={e=>setIndex(Math.max(r0,Math.min(r1,Math.trunc(Number(e.target.value))-1)))}/></label>
                    : <><label className="dg__field">Показатель<select value={index} onChange={e=>setIndex(Number(e.target.value))}>
                        {columns.slice(c0,c1+1).map((c,i)=><option key={c.id} value={i+c0}>{c.label}</option>)}</select></label>
                    <label className="dg__field">Подписи<select value={labelId} onChange={e=>setLabelId(e.target.value)}>
                        <option value="">Номер строки</option>{columns.filter(c=>c.getValue).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label></>}
            </div>
            {numeric ? <>
                <div className="dg__chart-stats">
                    {[['Сумма',sum],['Среднее',sum/numeric],['Минимум',min],['Максимум',max]].map(([label,v])=>
                        <div key={label}><small>{label}</small><strong>{fmt.format(Number(v))}</strong></div>)}
                </div>
                <svg role="img" aria-label="График выделенных значений" viewBox="0 0 720 320" width="100%" className="dg__selection-chart">
                    {steps.map((v,i)=><g key={i}><line x1="80" x2="680" y1={y(v)} y2={y(v)} stroke="var(--dg-border)" />
                        <text x="72" y={y(v)+4} textAnchor="end">{axis.format(v)}</text></g>)}
                    <line x1="80" x2="680" y1={y(0)} y2={y(0)} stroke="var(--dg-muted)"/>
                    {type==='line' && <path d={points.map((p,i)=>p.value===null?'':(points[i-1]?.value==null?'M':'L')+x(p.index)+' '+y(p.value)).join(' ')}
                        fill="none" stroke="var(--dg-accent)" strokeWidth="2"/>}
                    {points.map((p,i)=><g key={p.index}>
                        {p.value!==null && <g fill={p.value<0?'#d34850':'var(--dg-accent)'}>
                            <title>{p.label} · {fmt.format(p.value)}</title>
                            {type==='line'?<circle cx={x(p.index)} cy={y(p.value)} r={points.length>100?1.8:4}/>:
                                <rect x={x(p.index)-width/2} y={Math.min(y(p.value),y(0))} width={width} height={Math.abs(y(p.value)-y(0))} rx="2"/>}
                        </g>}
                        {i%Math.ceil(points.length/6)===0 && <text x={x(p.index)} y="288" textAnchor="middle">{p.label.length>12?p.label.slice(0,11)+'…':p.label}</text>}
                    </g>)}
                </svg>
                {points.length<count && <p className="dg__muted">На графике выборка из {points.length} точек. Статистика рассчитана по всем {numeric} числам.</p>}
            </> : <p>В этом ряду нет числовых значений. Выберите другой показатель.</p>}
        </div>
    </GridDialog>;
}
