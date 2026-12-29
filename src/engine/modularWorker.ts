import type { DataColumn, GridValue } from '../gridModel.js';
import type { DataSourcePage, DataSourceRequest } from './modularSource.js';
import { filterAdvancedRows, readAdvancedFilters } from './advancedFiltering.js';
import { compileFilter } from './filtering.js';
import { createGridSorter } from './sorting.js';

/** Serializable mapping. IDs match Grid columns; fields are own properties of the row. */
export interface WorkerColumn<T> {
    id: string;
    field: Extract<keyof T,string>;
    sortable?: boolean;
    filterable?: boolean;
}
export type ModularWorkerRequest<T> =
    | {kind:'init';rows:readonly T[];columns:readonly WorkerColumn<T>[]}
    | {kind:'query';id:number;query:DataSourceRequest};
export type ModularWorkerResponse<T> =
    | {kind:'ready'}
    | {kind:'result';id:number;page:DataSourcePage<T>}
    | {kind:'error';id:number|null;message:string};

export function workerColumns<T extends object>(definitions:readonly WorkerColumn<T>[]): DataColumn<T>[] {
    if(!Array.isArray(definitions))throw new Error('Некорректная схема Worker.');
    const ids=new Set<string>();
    return definitions.map((def:WorkerColumn<T>)=>{
        if(!def||typeof def.id!=='string'||!def.id||ids.has(def.id)||typeof def.field!=='string'||!def.field||
            (def.sortable!==undefined&&typeof def.sortable!=='boolean')||(def.filterable!==undefined&&typeof def.filterable!=='boolean'))
            throw new Error('Некорректная колонка Worker.');
        ids.add(def.id);
        return {id:def.id,width:100,sortable:def.sortable!==false,filterable:def.filterable!==false,getValue:(row:T):GridValue=>{
            const value:unknown=Object.hasOwn(row,def.field)?row[def.field]:undefined;
            if(value==null||typeof value==='number'||typeof value==='string'||typeof value==='boolean'||value instanceof Date)return value;
            throw new Error('Поле '+def.field+' должно содержать простое значение или Date.');
        }};
    });
}

/** Cache the last global query, not individual pages. Never mutate the input array. */
export function createWorkerPageReader<T>(rows:readonly T[],columns:readonly DataColumn<T>[]) {
    const byId=new Map(columns.map(c=>[c.id,c]));
    const requireColumn=(id:string,kind:'sortable'|'filterable')=>{
        const column=byId.get(id);
        if(!column?.getValue||column[kind]===false)throw new Error('Недоступная колонка Worker: '+id);
        return column;
    };
    let cachedKey:string|undefined, cached:readonly T[]=rows;
    return (query:DataSourceRequest):DataSourcePage<T>=>{
        if(!query||!Number.isSafeInteger(query.offset)||query.offset<0||!Number.isSafeInteger(query.limit)||query.limit<1||
            !Array.isArray(query.sort)||!Array.isArray(query.quickFilters)||
            (query.advancedFilters!==null&&typeof query.advancedFilters!=='object'))throw new Error('Некорректный запрос Worker.');
        const key=JSON.stringify([query.sort,query.quickFilters,query.advancedFilters]);
        if(cachedKey!==key){
            const rules=query.sort.map(rule=>{
                if(!rule||(rule.direction!=='asc'&&rule.direction!=='desc'))throw new Error('Некорректная сортировка Worker.');
                return {column:requireColumn(rule.columnId,'sortable'),direction:rule.direction};
            });
            let filtered=rows;
            if(query.advancedFilters!==null){
                const advanced=readAdvancedFilters(query.advancedFilters);
                for(const f of advanced.filters)requireColumn(f.columnId,'filterable');
                filtered=filterAdvancedRows(rows,columns,advanced);
            }else{
                const filters=query.quickFilters.map(f=>{
                    if(!f||typeof f.value!=='string')throw new Error('Некорректный фильтр Worker.');
                    const column=requireColumn(f.columnId,'filterable');
                    return {get:column.getValue!,test:compileFilter({mode:'and',clauses:[{operator:'contains',value:f.value}]})};
                });
                if(filters.length)filtered=rows.filter(row=>filters.every(f=>f.test(f.get(row))));
            }
            cached=createGridSorter(rules)(filtered);
            cachedKey=key;
        }
        return {total:cached.length,rows:cached.slice(query.offset,query.offset+query.limit)};
    };
}
