import { columnTotals, valueKey, valueText } from '../gridModel.js';
import type { DataColumn, GridValue, PivotConfig, ColumnOverride } from '../gridModel.js';

export interface PivotRow {
    key: string;
    label: string;
    values: Map<string,GridValue>;
    total: GridValue;
}
export interface PivotData {
    headers: { key:string; label:string }[];
    rows: PivotRow[];
    totals: PivotRow;
}
/** The legacy PivotConfig remains unchanged. Default uses the column's own reducer. */
export type PivotCalculation = Omit<PivotConfig,'aggregate'> & {aggregate:PivotConfig['aggregate']|'default'};
export interface PivotLimits { maxRows:number; maxColumns:number; maxCells:number }

/** Sparse buckets avoid allocating a dense rows × categories matrix.
 * Margins are reduced from source observations, including for non-additive modes. */
export function buildPivot<T>(rows: readonly T[], columns: readonly DataColumn<T>[], config: PivotCalculation, limits?:PivotLimits): PivotData {
    const rowKey = columns.find(c=>c.id===config.row)?.getValue;
    const columnKey = columns.find(c=>c.id===config.column)?.getValue;
    const metric = columns.find(c=>c.id===config.value);
    if (!rowKey || !columnKey || !metric || (!metric.getValue && !(config.aggregate==='default' && metric.getTotal))) throw new Error('Выберите строки, столбцы и показатель.');
    if (config.row === config.column) throw new Error('Выберите разные колонки для строк и столбцов.');
    if (config.aggregate === 'weightedAvg' && !columns.some(c=>c.id===config.weight && c.getValue)) {
        throw new Error('Выберите колонку весов.');
    }
    const group = new Map<string,{ label:string; entries:Map<string,T[]>; all:T[] }>();
    const headers = new Map<string,string>(), totals = new Map<string,T[]>();
    const append = (dest:Map<string,T[]>,key:string,row:T) => {
        const bucket = dest.get(key);
        if (bucket) bucket.push(row); else dest.set(key,[row]);
    };
    for (const row of rows) {
        const r = rowKey(row), c = columnKey(row);
        const y = valueKey(r), x = valueKey(c);
        if (!headers.has(x)) headers.set(x,valueText(c) || '(Пусто)');
        let bucket = group.get(y);
        if (!bucket) {
            bucket = {label:valueText(r) || '(Пусто)',entries:new Map(),all:[]};
            group.set(y,bucket);
        }
        // The sparse reducer is bounded by the size of the eventual dense view/export.
        if (limits && (group.size > limits.maxRows || headers.size > limits.maxColumns ||
            (group.size+2)*(headers.size+2)>limits.maxCells)) {
            throw new Error('Слишком много строк или столбцов сводной. Уточните фильтры или выберите менее детальные поля.');
        }
        append(bucket.entries,x,row);
        bucket.all.push(row);
        append(totals,x,row);
    }
    const options:Record<string,ColumnOverride> = config.aggregate==='default' ? {} : { [metric.id]: { aggregate:config.aggregate, weightColumnId:config.weight } };
    const reduce = (items:readonly T[])=>columnTotals(items,[metric],options,columns).get(metric.id);
    function summary(entries:Map<string,T[]>,all:readonly T[],key:string,label:string):PivotRow {
        return { key,label,values:new Map([...entries].map(([x,bucket])=>[x,reduce(bucket)])),total:reduce(all) };
    }
    return {
        headers:[...headers].map(([key,label])=>({key,label})),
        rows:[...group].map(([key,b])=>summary(b.entries,b.all,key,b.label)),
        totals:summary(totals,rows,'total','Итого'),
    };
}
export function* pivotValues(data: PivotData) {
    for (const row of data.rows) yield [row.label,...data.headers.map(h=>row.values.get(h.key)),row.total];
    yield [data.totals.label,...data.headers.map(h=>data.totals.values.get(h.key)),data.totals.total];
}
