import { activeFilter, buildGridView, defaultGridState } from '../gridModel.js';
import type { DataColumn, GridState } from '../gridModel.js';
import { compileFormulas } from './formulas.js';

export interface GridQuery {
    filters: GridState['filters'];
    sort: GridState['sort'];
    search: string;
    formulas: NonNullable<GridState['formulas']>;
}
export interface PageRequest extends GridQuery {
    offset: number;
    limit: number;
}
export interface PageResult<T> { rows: readonly T[]; total: number }
export type PageSource<T> = (query:PageRequest, signal:AbortSignal) => Promise<PageResult<T>>;
export function gridQuery<T>(state:GridState, columns: readonly DataColumn<T>[]):GridQuery {
    const byId = new Map(columns.map(c=>[c.id,c]));
    const formulas = state.formulas ?? [];
    const calculated = new Set(compileFormulas(columns,formulas).computed.map(c=>c.id));
    return {
        filters: Object.fromEntries(Object.entries(state.filters).filter(([id,f])=>{
            const c=byId.get(id);
            return activeFilter(f) && (calculated.has(id) || c?.getValue && c.filterable!==false);
        })),
        sort:state.sort.filter(rule=>{
            const c=byId.get(rule.columnId);
            return calculated.has(rule.columnId) || c?.getValue && c.sortable!==false;
        }),
        formulas, search:state.search?.trim() ?? '',
    };
}
export function validatePage<T>(result:PageResult<T>, request:PageRequest) {
    if (!Array.isArray(result?.rows) || !Number.isSafeInteger(result.total) || result.total < 0 ||
        result.rows.length > request.limit || (result.rows.length && request.offset+result.rows.length>result.total)) {
        throw new Error('Источник вернул неверную страницу данных.');
    }
    return result;
}

/** Flat data, for use in a dedicated worker or a trusted in-process provider.
 * Keep just the last sorted query to avoid repeating the sort while paging. */
export function localPageReader<T>(rows:readonly T[],columns:readonly DataColumn<T>[]) {
    let previous='', result=rows;
    return ({offset,limit,...query}:PageRequest):PageResult<T> => {
        const key=JSON.stringify(query);
        if(previous!==key) {
            const extra=compileFormulas(columns,query.formulas).computed.map(c=>({...c,width:100}));
            result=buildGridView(rows,[...columns,...extra],{...defaultGridState(),...query},undefined).rows;
            previous=key;
        }
        return {total:result.length,rows:result.slice(offset,offset+limit)};
    };
}
