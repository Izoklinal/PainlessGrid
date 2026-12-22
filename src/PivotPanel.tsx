import { useMemo, useState } from 'react';
import { VirtualTable } from './VirtualTable.js';
import type { VirtualColumn } from './types.js';
import { buildPivot, pivotValues } from './engine/pivot.js';
import type { PivotRow } from './engine/pivot.js';
import type { DataColumn, GridValue, PivotConfig } from './gridModel.js';
import { aggregates } from './ColumnTools.js';
import { downloadXlsx } from './xlsx.js';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });
const text = (value:GridValue) => typeof value === 'number' ? number.format(value) : '—';
const rowKey = (row:PivotRow) => row.key;
const initial: PivotConfig = {row:'',column:'',value:'',aggregate:'sum',weight:''};

export function PivotPanel<T>({ load, columns, config = initial, save }: {
    load: () => T[];
    columns: readonly (DataColumn<T> & {label: string})[];
    config: PivotConfig | undefined;
    save: (next:PivotConfig) => void;
}) {
    const [error,setError] = useState('');
    const eligible = columns.filter(c=>c.getValue);
    const label = (id:string) => eligible.find(c=>c.id===id)?.label ?? '';
    const data = useMemo(() => {
        if (!config.row || !config.column || !config.value) return null;
        try { return buildPivot(load(),columns,config); }
        catch (e) { return e as Error; }
    },[config,load,columns]);
    const preview = useMemo<VirtualColumn<PivotRow>[]>(()=> !data || data instanceof Error ? [] : [
        {id:'label',header:label(config.row),width:130,pin:'left',align:'left',renderCell:({row})=>row.label},
        ...data.headers.map((h): VirtualColumn<PivotRow> => ({
            id:h.key,header:h.label,width:124,align:'right',renderCell:({row})=>text(row.values.get(h.key)),
        })),
        {id:'total',header:'Итого',width:122,align:'right',pin:'right',renderCell:({row})=>text(row.total)},
    ],[data, config.row]);
    function field(key:'row'|'column'|'value'|'weight',title:string) {
        return <label className="dg__field">{title}
            <select aria-label={title} value={config[key]} onChange={e=>{ save({...config,[key]:e.target.value});setError(''); }}>
                <option value="">Выберите колонку…</option>
                {eligible.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
        </label>;
    }
    return <>
        <h3>Сводная таблица</h3>
        <div className="dg__settings-grid">
            {field('row','Строки')}{field('column','Столбцы')}{field('value','Показатель')}
            <label className="dg__field">Вычисление
                <select value={config.aggregate} onChange={e=>save({...config,aggregate:e.target.value as PivotConfig['aggregate']})}>
                    {Object.entries(aggregates).map(([v,title])=><option key={v} value={v}>{title}</option>)}
                </select>
            </label>
            {config.aggregate==='weightedAvg' && field('weight','Колонка весов')}
        </div>
        {data instanceof Error ? <p role="alert">{data.message}</p> : data && <>
            <VirtualTable rows={data.rows} columns={preview} getRowId={rowKey} rowHeight={34} headerHeight={32}
                style={{height:252,fontSize:12}} ariaLabel="Сводная таблица" emptyState="Нет совпадений"
                summary={{height:34,renderCell:c => c.id==='label' ? 'Итого' : text(c.id==='total' ? data.totals.total : data.totals.values.get(c.id))}} />
            <div className="dg__line dg__actions dg__wrap">
                <span className="dg__muted">Строк {data.rows.length} · Столбцов {data.headers.length}</span>
                <span className="dg__spacer" />
                <button type="button" className="dg__primary" disabled={!data.rows.length} onClick={()=>{
                    try {
                        downloadXlsx('pivot.xlsx',[label(config.row),...data.headers.map(h=>h.label),'Итого'],pivotValues(data));
                        setError('');
                    } catch (e) { setError((e as Error).message); }
                }}>Скачать сводную XLSX</button>
            </div>
        </>}
        {error && <p role="alert">{error}</p>}
        <p className="dg__muted">Сводная использует текущие фильтры и тот же набор строк, что и строка итогов.</p>
    </>;
}
