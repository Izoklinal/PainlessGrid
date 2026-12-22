import { bounds, valueText } from '../gridModel.js';
import type { DataColumn, Selection } from '../gridModel.js';

export const SERIES_PAGE_SIZE = 12;
export const POINT_LIMIT = 400;
export const SERIES_COLORS = ['#4084ef','#16a085','#e8912d','#d65d86','#8b65d8','#00a4c7',
    '#b77b35','#74ad40','#da5555','#7589b7','#b76ce1','#96965a'] as const;

export interface ChartPoint { index:number; label:string; value:number|null }
export interface ChartSeries { index:number; label:string; color:string; points:ChartPoint[]; numeric:number; sum:number }
export function buildChartSeries<T>(rows:readonly T[], columns:readonly (DataColumn<T>&{label:string})[],
    selection:Selection, byRow:boolean, indexes:readonly number[], labelId:string) {
    const {r0,r1,c0,c1}=bounds(selection);
    const count=byRow?c1-c0+1:r1-r0+1;
    const step=Math.max(1,Math.ceil(count/POINT_LIMIT));
    const readLabel=columns.find(c=>c.id===labelId)?.getValue;
    const rowLabel=(i:number) => {
        const row=rows[i], label=row===undefined?'':valueText(readLabel?.(row));
        return label ? label+' · '+(i+1) : 'Строка '+(i+1);
    };
    const xLabel=(i:number) => byRow ? columns[c0+i]?.label ?? '' : rowLabel(r0+i);
    let min=Infinity,max=-Infinity,sum=0,numeric=0;
    const series:ChartSeries[]=indexes.map(index=>{
        const points:ChartPoint[]=[];
        let seriesSum=0,seriesNumeric=0;
        for(let i=0;i<count;i++){
            const row=rows[byRow?index:r0+i],column=columns[byRow?c0+i:index];
            const raw=row===undefined?undefined:column?.getValue?.(row);
            const value=typeof raw==='number'&&Number.isFinite(raw)?raw:null;
            if(value!==null){
                min=Math.min(min,value);max=Math.max(max,value);sum+=value;numeric++;
                seriesSum+=value;seriesNumeric++;
            }
            if(i%step===0||i===count-1)points.push({index:i,label:xLabel(i),value});
        }
        const offset=index-(byRow?r0:c0);
        return {index,label:byRow?rowLabel(index):columns[index]?.label??'Столбец '+(index+1),
            color:SERIES_COLORS[offset%SERIES_COLORS.length],points,numeric:seriesNumeric,sum:seriesSum};
    });
    return {series,count,min,max,sum,numeric};
}
