import { AGGREGATES } from '../gridModel.js';
import type { Aggregate } from '../gridModel.js';
export interface AnalyticsState {
    version: 1;
    showTotals: boolean;
    groupBy: string[];
    showGroupTotals: boolean;
    collapsed: boolean;
    exceptions: string[];
    groupTotalOverrides: {id:string;enabled:boolean}[];
    aggregates: {columnId:string;aggregate:Aggregate|false;weightColumnId?:string}[];
}
export const emptyAnalytics: AnalyticsState = {version:1,showTotals:false,groupBy:[],showGroupTotals:false,collapsed:false,exceptions:[],groupTotalOverrides:[],aggregates:[]};
export function readAnalyticsState(input:unknown):AnalyticsState {
    if(!input||typeof input!=='object'||Array.isArray(input))return emptyAnalytics;
    const s=input as Partial<AnalyticsState>;
    if(s.version!==1)return emptyAnalytics;
    const strings=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string'))]:[];
    const overrides=new Map<string,{id:string;enabled:boolean}>();
    if(Array.isArray(s.groupTotalOverrides))for(const r of s.groupTotalOverrides)if(r&&typeof r.id==='string'&&typeof r.enabled==='boolean')overrides.set(r.id,{id:r.id,enabled:r.enabled});
    const aggregates=new Map<string,AnalyticsState['aggregates'][number]>();
    if(Array.isArray(s.aggregates))for(const a of s.aggregates)if(a&&typeof a.columnId==='string'&&(a.aggregate===false||AGGREGATES.includes(a.aggregate)))aggregates.set(a.columnId,{columnId:a.columnId,aggregate:a.aggregate,...(typeof a.weightColumnId==='string'?{weightColumnId:a.weightColumnId}:{})});
    return {version:1,showTotals:s.showTotals===true,groupBy:strings(s.groupBy),showGroupTotals:s.showGroupTotals===true,collapsed:s.collapsed===true,exceptions:strings(s.exceptions),groupTotalOverrides:[...overrides.values()],aggregates:[...aggregates.values()]};
}
