import { AGGREGATES } from '../gridModel.js';
import type { Aggregate, DataColumn, GridValue } from '../gridModel.js';
import { buildPivot } from './pivot.js';
import type { PivotCalculation, PivotData, PivotLimits, PivotRow } from './pivot.js';
import { compareGridValues } from './sorting.js';

export interface PivotState extends PivotCalculation {
    version:1;
    showRowTotals:boolean;
    showColumnTotals:boolean;
    sortBy:string;
    direction:'asc'|'desc';
}
export const emptyPivot:PivotState={
    version:1,row:'',column:'',value:'',weight:'',aggregate:'sum',
    showRowTotals:true,showColumnTotals:true,sortBy:'',direction:'asc',
};
export const defaultPivotLimits:Readonly<PivotLimits>=Object.freeze({maxRows:100000,maxColumns:512,maxCells:1000000});

/** Untrusted saved settings are normalized; no executable data is accepted. */
export function readPivotState(raw:unknown):PivotState {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return {...emptyPivot};
    const s=raw as Record<string,unknown>;
    if(s.version!==1)return {...emptyPivot};
    const str=(key:string)=>typeof s[key]==='string' ? s[key] as string : '';
    return {...emptyPivot,row:str('row'),column:str('column'),value:str('value'),weight:str('weight'),
        aggregate:s.aggregate==='default'||AGGREGATES.includes(s.aggregate as Aggregate)?s.aggregate as PivotCalculation['aggregate']:'sum',
        showRowTotals:s.showRowTotals!==false,showColumnTotals:s.showColumnTotals!==false,
        sortBy:str('sortBy'),direction:s.direction==='desc'?'desc':'asc'};
}

export function buildModularPivot<T>(rows:readonly T[],columns:readonly DataColumn<T>[],state:PivotState,limits:Readonly<PivotLimits>=defaultPivotLimits):PivotData {
    if(![limits.maxRows,limits.maxColumns,limits.maxCells].every(x=>Number.isSafeInteger(x)&&x>0))throw new Error('Некорректные лимиты сводной.');
    const data=buildPivot(rows,columns,state,limits);
    if((data.rows.length+2)*(data.headers.length+2)>limits.maxCells)throw new Error('Превышен лимит ячеек сводной.');
    return sortModularPivot(data,state);
}

export function sortModularPivot(data:PivotData,state:Pick<PivotState,'sortBy'|'direction'>):PivotData {
    const {sortBy,direction}=state;
    const validHeader=data.headers.some(h=>'column:'+h.key===sortBy);
    if(sortBy==='label'||sortBy==='total'||validHeader){
        const get=(r:PivotRow):GridValue=>sortBy==='label'?r.label:sortBy==='total'?r.total:r.values.get(sortBy.slice(7));
        return {...data,rows:[...data.rows].sort((a,b)=>compareGridValues(get(a),get(b),direction))};
    }
    return data;
}

/** One projection for the preview and the downloadable workbook. */
export function* modularPivotValues(data:PivotData,state:PivotState):Generator<GridValue[]> {
    const values=(row:PivotRow)=>[row.label,...data.headers.map(h=>row.values.get(h.key)),...(state.showRowTotals?[row.total]:[])];
    for(const row of data.rows)yield values(row);
    if(state.showColumnTotals)yield values(data.totals);
}
export function modularPivotHeaders(data:PivotData,state:PivotState,rowLabel:string):string[] {
    return [rowLabel,...data.headers.map(h=>h.label),...(state.showRowTotals?['Итого']:[])];
}
