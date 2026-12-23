import type { DataColumn, GridValue } from '../gridModel.js';
import { lower, valueText } from './values.js';
import { valueKey } from './filtering.js';

export type AdvancedFilterType = 'text' | 'number' | 'date';
export type AdvancedFilterOperator = 'contains' | 'notContains' | 'startsWith' | 'endsWith' | 'equals' | 'notEquals' |
    'in' | 'empty' | 'notEmpty' | 'gt' | 'gte' | 'lt' | 'lte' | 'between';
export interface AdvancedFilterClause { type: AdvancedFilterType; operator: AdvancedFilterOperator; value: string; second?: string }
export interface AdvancedColumnFilter {
    columnId: string;
    mode: 'and' | 'or';
    clauses: AdvancedFilterClause[];
    /** Case-insensitive substring search, intersected with clauses and facets. */
    quick?: string;
    /** Undefined = all values, [] = no values. Intersected with conditions. */
    selectedKeys?: string[];
}
export interface AdvancedFilterState { version: 1; search: string; filters: AdvancedColumnFilter[] }
export const emptyAdvancedFilters: AdvancedFilterState = { version: 1, search: '', filters: [] };
const common = ['equals','notEquals','empty','notEmpty'] as const;
export const advancedOperators: Readonly<Record<AdvancedFilterType, readonly AdvancedFilterOperator[]>> = {
    text: ['contains','notContains','startsWith','endsWith','in',...common],
    number: [...common,'gt','gte','lt','lte','between'],
    date: [...common,'gt','gte','lt','lte','between'],
};
export function defaultAdvancedFilter(columnId:string):AdvancedColumnFilter {return {columnId,mode:'and',clauses:[]};}
const numberValue = (x:GridValue):number|null => {
    if(typeof x==='number')return Number.isFinite(x)?x:null;
    if(typeof x!=='string'||!x.trim()||!/^[-+]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[-+]?\d+)?$/i.test(x.trim()))return null;
    const n=Number(x.trim().replace(',','.'));return Number.isFinite(n)?n:null;
};
/** Compare UTC calendar days. Non-ISO strings and invalid dates are not dates. */
const dayValue = (x:GridValue):number|null => {
    if(x instanceof Date)return Number.isFinite(x.getTime())?Math.floor(x.getTime()/86400000):null;
    if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(x))return null;
    const date=x.slice(0,10), exact=new Date(date+'T00:00:00Z');
    if(!Number.isFinite(exact.getTime())||exact.toISOString().slice(0,10)!==date)return null;
    const n=Date.parse(x);return Number.isFinite(n)?Math.floor(n/86400000):null;
};
const isEmpty = (value:GridValue)=>value==null||value===''||(value instanceof Date&&!Number.isFinite(value.getTime()));
export function validAdvancedClause(c:AdvancedFilterClause):boolean {
    if(!advancedOperators[c.type]?.includes(c.operator))return false;
    if(c.operator==='empty'||c.operator==='notEmpty')return true;
    if(c.type==='text')return c.operator==='in'?c.value.split(/[;\r\n]+/).some(v=>v.trim()):Boolean(c.value.trim());
    const parse=c.type==='number'?numberValue:dayValue;
    return parse(c.value)!==null&&(c.operator!=='between'||parse(c.second)!==null);
}
export function compileAdvancedClause(c:AdvancedFilterClause):(value:GridValue)=>boolean {
    if(!validAdvancedClause(c))return ()=>false;
    if(c.operator==='empty')return isEmpty;
    if(c.operator==='notEmpty')return v=>!isEmpty(v);
    if(c.type==='text'){
        const expected=lower(c.value), set=c.operator==='in'?new Set(c.value.split(/[;\r\n]+/).map(lower).filter(Boolean)):null;
        return value=>{
            if(isEmpty(value))return false;
            const x=lower(value);
            switch(c.operator){
                case 'contains':return x.includes(expected);
                case 'notContains':return !x.includes(expected);
                case 'startsWith':return x.startsWith(expected);
                case 'endsWith':return x.endsWith(expected);
                case 'equals':return x===expected;
                case 'notEquals':return x!==expected;
                case 'in':return set!.has(x);
                default:return false;
            }
        };
    }
    const parse=c.type==='number'?numberValue:dayValue;
    const y=parse(c.value)!,z=parse(c.second);
    return value=>{
        const x=parse(value);if(x===null)return false;
        switch(c.operator){
            case 'equals':return x===y;
            case 'notEquals':return x!==y;
            case 'gt':return x>y;
            case 'gte':return x>=y;
            case 'lt':return x<y;
            case 'lte':return x<=y;
            case 'between':return z!==null&&x>=Math.min(y,z)&&x<=Math.max(y,z);
            default:return false;
        }
    };
}
export function activeAdvancedFilter(f:AdvancedColumnFilter|undefined):boolean {
    return Boolean(f&&(f.quick?.trim()||f.clauses.length||f.selectedKeys!==undefined));
}
export function replaceAdvancedFilter(state:AdvancedFilterState,filter:AdvancedColumnFilter):AdvancedFilterState {
    return {...state,filters:[...state.filters.filter(f=>f.columnId!==filter.columnId),...(activeAdvancedFilter(filter)?[filter]:[])]};
}
/** Validates persisted/controlled JSON. Reject malformed conditions instead of silently broadening the results. */
export function readAdvancedFilters(raw:unknown):AdvancedFilterState {
    const fail=()=>{throw new Error('Некорректная конфигурация фильтров');};
    if(!raw||typeof raw!=='object')return fail();
    const s=raw as Record<string,unknown>;
    if(s.version!==1||typeof s.search!=='string'||!Array.isArray(s.filters))return fail();
    const ids=new Set<string>(),filters:AdvancedColumnFilter[]=[];
    for(const entry of s.filters){
        if(!entry||typeof entry!=='object')return fail();
        const f=entry as Record<string,unknown>;
        if(typeof f.columnId!=='string'||!f.columnId||ids.has(f.columnId)||(f.mode!=='and'&&f.mode!=='or')||!Array.isArray(f.clauses))return fail();
        ids.add(f.columnId);
        const clauses:AdvancedFilterClause[]=[];
        for(const entry of f.clauses){
            if(!entry||typeof entry!=='object')return fail();
            const c=entry as Record<string,unknown>;
            if((c.type!=='text'&&c.type!=='number'&&c.type!=='date')||typeof c.operator!=='string'||typeof c.value!=='string'||(c.second!==undefined&&typeof c.second!=='string'))return fail();
            const clause:AdvancedFilterClause={type:c.type,operator:c.operator as AdvancedFilterOperator,value:c.value,...(typeof c.second==='string'?{second:c.second}:{})};
            if(!validAdvancedClause(clause))return fail();
            clauses.push(clause);
        }
        if(f.selectedKeys!==undefined&&(!Array.isArray(f.selectedKeys)||f.selectedKeys.some(k=>typeof k!=='string')))return fail();
        if(f.quick!==undefined&&typeof f.quick!=='string')return fail();
        filters.push({columnId:f.columnId,mode:f.mode,clauses,...(typeof f.quick==='string'?{quick:f.quick}:{}),...(Array.isArray(f.selectedKeys)?{selectedKeys:[...new Set<string>(f.selectedKeys)]}:{})});
    }
    return {version:1,search:s.search,filters};
}

function compileColumn(f:AdvancedColumnFilter){
    const tests=f.clauses.map(compileAdvancedClause),keys=f.selectedKeys===undefined?null:new Set(f.selectedKeys);
    const quick=lower(f.quick);
    return (value:GridValue)=>(!quick||lower(value).includes(quick))&&(!keys||keys.has(valueKey(value)))&&(!tests.length||(f.mode==='or'?tests.some(t=>t(value)):tests.every(t=>t(value))));
}
export function filterAdvancedRows<T>(rows:readonly T[],columns:readonly DataColumn<T>[],state:AdvancedFilterState,except?:string):readonly T[]{
    const available=columns.filter(c=>c.getValue&&c.filterable!==false);
    const byId=new Map(available.map(c=>[c.id,c.getValue!]));
    const tests=state.filters.flatMap(f=>{const get=byId.get(f.columnId);return get&&f.columnId!==except&&activeAdvancedFilter(f)?[{get,test:compileColumn(f)}]:[];});
    const tokens=state.search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if(!tests.length&&!tokens.length)return rows;
    return rows.filter(row=>{
        if(!tests.every(({get,test})=>test(get(row))))return false;
        if(!tokens.length)return true;
        const texts=available.map(c=>lower(c.getValue!(row)));
        return tokens.every(token=>texts.some(text=>text.includes(token)));
    });
}
export interface AdvancedFacet {key:string;label:string;count:number}
export function getAdvancedFacets<T>(id:string,rows:readonly T[],columns:readonly DataColumn<T>[],state:AdvancedFilterState):AdvancedFacet[]{
    const get=columns.find(c=>c.id===id&&c.filterable!==false)?.getValue;
    if(!get)return [];
    const counts=new Map<string,AdvancedFacet>();
    for(const row of filterAdvancedRows(rows,columns,state,id)){
        const value=get(row),key=valueKey(value),previous=counts.get(key);
        if(previous)previous.count++;else counts.set(key,{key,label:valueText(value)||'(Пусто)',count:1});
    }
    // Preserve selected values that are temporarily excluded by other filters.
    for(const key of state.filters.find(f=>f.columnId===id)?.selectedKeys??[]){
        if(!counts.has(key))counts.set(key,{key,label:key==='empty:'?'(Пусто)':key.slice(key.indexOf(':')+1),count:0});
    }
    const compare=new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
    return [...counts.values()].sort((a,b)=>compare.compare(a.label,b.label)||a.key.localeCompare(b.key));
}
