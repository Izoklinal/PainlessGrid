import { buildRowModel, positiveSize } from '../model.js';
import type { RowId, RowLayout, RowModelOptions, RowPins, RowPinSide } from '../model.js';

export const rowKey = (id: RowId) => typeof id + ':' + String(id);
export const MIN_ROW_HEIGHT = 24;
export const MAX_ROW_HEIGHT = 480;
export interface RowLayoutState {
    version: 1;
    pins: { id: RowId; side: RowPinSide }[];
    heights: { id: RowId; height: number }[];
    expanded: RowId[];
}
export const emptyRowLayout: RowLayoutState = { version: 1, pins: [], heights: [], expanded: [] };
const validId = (id: unknown): id is RowId => typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id));
export function clampRowHeight(height: number): number {
    return Math.min(MAX_ROW_HEIGHT, Math.max(MIN_ROW_HEIGHT, positiveSize(height, 32)));
}
export function readRowLayoutState(raw: unknown): RowLayoutState {
    if (!raw || typeof raw !== 'object' || (raw as Partial<RowLayoutState>).version !== 1) return emptyRowLayout;
    const s = raw as Partial<RowLayoutState>;
    const pins = new Map<RowId, RowLayoutState['pins'][number]>();
    const heights = new Map<RowId, RowLayoutState['heights'][number]>();
    if (Array.isArray(s.pins)) for (const p of s.pins)
        if (p && validId(p.id) && (p.side === 'top' || p.side === 'bottom')) pins.set(p.id, {id:p.id,side:p.side});
    if (Array.isArray(s.heights)) for (const h of s.heights)
        if (h && validId(h.id) && typeof h.height === 'number' && Number.isFinite(h.height)) heights.set(h.id,{id:h.id,height:clampRowHeight(h.height)});
    return {version:1,pins:[...pins.values()],heights:[...heights.values()],expanded:Array.isArray(s.expanded)?[...new Set(s.expanded.filter(validId))]:[]};
}
export function rowPins(state: RowLayoutState): RowPins {
    return Object.fromEntries(state.pins.map(p => [rowKey(p.id), p.side]));
}
/** Enumerate expandable rows without recursing on cycles or ambiguous IDs. */
export function expandableIds<T>(rows: readonly T[], getId:(r:T)=>RowId, children:(r:T)=>readonly T[]|undefined): RowId[] {
    const seen = new Set<RowId>(), result:RowId[] = [], stack = [...rows].reverse();
    while (stack.length) {
        const row=stack.pop()!, id=getId(row);
        if(seen.has(id)) throw new Error('PainlessGrid: duplicate row id: '+String(id));
        seen.add(id);
        const nested=children(row);
        if(nested?.length){result.push(id); for(let i=nested.length-1;i>=0;i--)stack.push(nested[i]);}
    }
    return result;
}
/** Reuse the root order produced by analytics, preserving all synthetic group rows.
 * Child rows are presentation-only: they never enter root queries/aggregates. */
export function composeRowLayout<T>(options: RowModelOptions<T>, grouped?:RowLayout<T>): RowLayout<T> {
    if(!grouped)return buildRowModel(options);
    const roots=grouped.positions.flatMap(p=>!('kind' in p)&&p.depth===0?[p.row]:[]);
    const data=buildRowModel({...options,rows:roots}).positions;
    const positions:RowLayout<T>['positions']=[];
    let cursor=0,height=0,index=0;
    const push=(p:RowLayout<T>['positions'][number])=>{
        const start=height;height+=p.height;
        positions.push({...p,start,end:height,...('kind' in p?{}:{index:index++})});
    };
    for(const p of grouped.positions){
        if('kind' in p)push(p);
        else if(p.depth===0){
            do{push(data[cursor++]);}while(cursor<data.length&&data[cursor].depth>0);
        }
    }
    return {positions,totalHeight:height};
}
