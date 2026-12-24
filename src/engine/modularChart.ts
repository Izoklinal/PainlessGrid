import { SERIES_COLORS, SERIES_PAGE_SIZE, POINT_LIMIT } from './chart.js';
import type { GridValue } from '../gridModel.js';

export type ChartSource = 'filtered'|'selection'|'groups'|'pivot';
export interface ChartState {
    version:1;
    source:ChartSource;
    type:'line'|'bar'|'scatter';
    direction:'rows'|'columns';
    labelId:string;
    valueIds:string[];
    legend:boolean;
    colors:Record<string,string>;
}
export const emptyChart:ChartState={version:1,source:'filtered',type:'line',direction:'columns',labelId:'',valueIds:[],legend:true,colors:{}};
export function readChartState(raw:unknown):ChartState {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return {...emptyChart};
    const s=raw as Record<string,unknown>;
    if(s.version!==1)return {...emptyChart};
    return {...emptyChart,
        source:s.source==='selection'||s.source==='groups'||s.source==='pivot'?s.source:'filtered',
        type:s.type==='bar'||s.type==='scatter'?s.type:'line',
        direction:s.direction==='rows'?'rows':'columns',
        labelId:typeof s.labelId==='string'?s.labelId:'',
        valueIds:Array.isArray(s.valueIds)?[...new Set(s.valueIds.filter((x):x is string=>typeof x==='string'))]:[],
        legend:s.legend!==false,
        colors:Object.fromEntries(Object.entries(s.colors&&typeof s.colors==='object'?s.colors:{}).filter(([,v])=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)))};
}
/** A lazy raw matrix: never allocate one object per input cell. */
export interface ChartMatrix {
    rowCount:number;
    columnCount:number;
    rowLabel:(index:number)=>string;
    columnLabel:(index:number)=>string;
    rowKey:(index:number)=>string;
    columnKey:(index:number)=>string;
    value:(row:number,column:number)=>GridValue;
}
export interface MatrixChartPoint { index:number; label:string; value:number|null }
export interface MatrixChartSeries { key:string; label:string; color:string; points:MatrixChartPoint[]; numeric:number; sum:number }
export function buildMatrixChart(matrix:ChartMatrix,state:ChartState,page=0,start=0,end=Infinity,hidden:ReadonlySet<string>=new Set()){
    const byRow=state.direction==='rows';
    const seriesCount=byRow?matrix.rowCount:matrix.columnCount;
    const count=byRow?matrix.columnCount:matrix.rowCount;
    const pages=Math.max(1,Math.ceil(seriesCount/SERIES_PAGE_SIZE));
    const current=Math.max(0,Math.min(pages-1,Math.floor(page)||0));
    const from=Math.max(0,Math.min(Math.max(0,count-1),Math.floor(start)||0));
    const to=Math.max(from,Math.min(count-1,Math.floor(end)));
    const step=Math.max(1,Math.ceil((to-from+1)/POINT_LIMIT));
    let min=Infinity,max=-Infinity,numeric=0;
    const series:MatrixChartSeries[]=[];
    for(let i=current*SERIES_PAGE_SIZE;i<Math.min(seriesCount,(current+1)*SERIES_PAGE_SIZE);i++){
        const key=JSON.stringify([state.source,state.direction,byRow?matrix.rowKey(i):matrix.columnKey(i)]);
        const points:MatrixChartPoint[]=[];
        let sum=0,n=0;
        for(let j=from;j<=to&&j<count;j++){
            const raw=matrix.value(byRow?i:j,byRow?j:i);
            const value=typeof raw==='number'&&Number.isFinite(raw)?raw:null;
            if(value!==null){sum+=value;n++;if(!hidden.has(key)){min=Math.min(min,value);max=Math.max(max,value);numeric++;}}
            if(j%step===from%step||j===to)points.push({index:j,label:byRow?matrix.columnLabel(j):matrix.rowLabel(j),value});
        }
        series.push({key,label:byRow?matrix.rowLabel(i):matrix.columnLabel(i),color:state.colors[key]??SERIES_COLORS[i%SERIES_COLORS.length],points,numeric:n,sum});
    }
    return {series,seriesCount,count,pages,page:current,from,to,min,max,numeric,step};
}
