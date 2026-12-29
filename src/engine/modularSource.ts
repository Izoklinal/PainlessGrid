import type { AdvancedFilterState } from './advancedFiltering.js';
import type { DataColumn, SortRule } from '../gridModel.js';

export interface DataSourceQuery {
    sort: readonly SortRule[];
    quickFilters: readonly {columnId:string; value:string}[];
    advancedFilters: AdvancedFilterState | null;
}
export interface DataSourceRequest extends DataSourceQuery {
    offset: number;
    limit: number;
}
export interface DataSourcePage<T> { rows: readonly T[]; total: number }
export type DataSource<T> = (request:DataSourceRequest, signal:AbortSignal)=>Promise<DataSourcePage<T>>;

/** Only current, enabled input columns are sent. Advanced filtering replaces Mini filtering. */
export function buildDataSourceQuery<T>(columns:readonly DataColumn<T>[],sort:readonly SortRule[],
    quick:ReadonlyMap<string,string>, advanced:AdvancedFilterState|null):DataSourceQuery {
    const byId=new Map(columns.map(c=>[c.id,c]));
    const canFilter=(id:string)=>{const c=byId.get(id);return !!c?.getValue&&c.filterable!==false;};
    return {
        sort:sort.filter(r=>{const c=byId.get(r.columnId);return !!c?.getValue&&c.sortable!==false;}),
        quickFilters:advanced?[]:[...quick].filter(([id,value])=>canFilter(id)&&value.trim()).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([columnId,value])=>({columnId,value})),
        advancedFilters:advanced?{version:1,search:advanced.search.trim(),filters:advanced.filters.filter(f=>canFilter(f.columnId)).sort((a,b)=>a.columnId<b.columnId?-1:a.columnId>b.columnId?1:0)}:null,
    };
}
export function validateDataSourcePage<T>(page:DataSourcePage<T>,request:DataSourceRequest):DataSourcePage<T>{
    if(!Array.isArray(page?.rows)||!Number.isSafeInteger(page.total)||page.total<0||
        page.rows.length!==Math.min(request.limit,Math.max(0,page.total-request.offset)))
        throw new Error('Источник вернул некорректную страницу.');
    return page;
}
export function lastDataSourceOffset(total:number,limit:number):number{
    return Math.max(0,Math.ceil(total/limit)-1)*limit;
}
