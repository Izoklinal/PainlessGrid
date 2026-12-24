import type { InteractionContext } from './types.js';
import type { ChartMatrix, ChartSource } from '../engine/modularChart.js';

export const CHART_REQUEST='pg.charts.request';
export const CHART_PIVOT='pg.charts.pivot';
export const SETTINGS_DIALOG='pg.settings.dialog';
export const CLOSED_SETTINGS:{open:boolean;tab:string|null}={open:false,tab:null};
export function openChart<T,P>(ctx:InteractionContext<T,P>,source:ChartSource,matrix?:ChartMatrix){
    if(matrix)ctx.updateInteractionState<ChartMatrix|null>(CHART_PIVOT,null,()=>matrix);
    ctx.updateInteractionState<ChartSource|null>(CHART_REQUEST,null,()=>source);
    ctx.updateInteractionState(SETTINGS_DIALOG,CLOSED_SETTINGS,()=>({open:true,tab:'charts:charts'}));
}
