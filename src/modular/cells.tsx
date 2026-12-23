import type { InteractionContext, ResolvedGridColumn } from './types.js';
import type { CellCoordinate, IdentitySelection, Selection } from '../engine/selection.js';
import { bounds, resolveIdentitySelection, selectionStats, selectionTsv } from '../engine/selection.js';

export const CELL_KEY = 'pg.cells';
interface Drag { pointerId: number }
export interface CellState { range: IdentitySelection | null; drag: Drag | null }
export const EMPTY_CELLS: CellState = { range: null, drag: null };

export function orderedColumns<T, P>(ctx: InteractionContext<T, P>) {
    const visible = ctx.columns.filter(c => !c.hidden);
    return [...visible.filter(c => c.pin === 'left'), ...visible.filter(c => !c.pin), ...visible.filter(c => c.pin === 'right')];
}
export function cellView<T, P>(ctx: InteractionContext<T, P>) {
    const columns = orderedColumns(ctx);
    const columnIndex = new Map(columns.map((c, i) => [c.id, i]));
    const state = ctx.getInteractionState(CELL_KEY, EMPTY_CELLS);
    const resolved = resolveIdentitySelection(state.range, ctx.presentedCells?.index ?? ctx.rowIndex, columnIndex);
    const range = resolved && !ctx.hasModule('range-selection') ? { anchor: resolved.focus, focus: resolved.focus } : resolved;
    const identity = (point: CellCoordinate) => ({ rowId: ctx.presentedCells ? JSON.stringify([ctx.presentedCells.rows[point.row].kind,ctx.presentedCells.rows[point.row].id]) : ctx.getRowId(ctx.rows[point.row]), columnId: columns[point.column].id });
    return { columns, columnIndex, state, range, identity, rowCount:ctx.presentedCells?.rows.length ?? ctx.rows.length };
}
export function setCellRange<T, P>(ctx: InteractionContext<T, P>, range: Selection | null, drag: Drag | null = null) {
    const { identity } = cellView(ctx);
    const next = range ? { anchor: identity(range.anchor), focus: identity(range.focus) } : null;
    ctx.updateInteractionState(CELL_KEY, EMPTY_CELLS, previous => {
        const old = previous.range;
        if (previous.drag === drag && ((!old && !next) || (old && next &&
            old.anchor.rowId === next.anchor.rowId && old.anchor.columnId === next.anchor.columnId &&
            old.focus.rowId === next.focus.rowId && old.focus.columnId === next.focus.columnId))) return previous;
        return { range: next, drag };
    });
}
export function interactiveTarget(target: EventTarget | null) {
    return target instanceof Element && Boolean(target.closest('input,textarea,select,button,a,[contenteditable="true"],[role="button"],[data-pg-interactive]'));
}
export function focusViewport<T, P>(ctx: InteractionContext<T, P>) {
    ctx.getTable()?.getElement()?.focus({ preventScroll: true });
}
/** Exactly one contributor handles pointer selection when several modules coexist. */
export function ownsCells<T, P>(ctx: InteractionContext<T, P>, id: string) {
    return id === (ctx.hasModule('range-selection') ? 'range-selection' : ctx.hasModule('keyboard') ? 'keyboard' : ctx.hasModule('clipboard') ? 'clipboard' : 'editing');
}
export function presentedIndex<T,P>(ctx:InteractionContext<T,P>,kind:'data'|'summary',id:import('../types.js').RowId) {
    return ctx.presentedCells ? ctx.presentedCells.index.get(JSON.stringify([kind,id])) : kind==='data'?ctx.rowIndex.get(id):undefined;
}
export function selectedValues<T,P>(ctx:InteractionContext<T,P>,columns:readonly ResolvedGridColumn<T,P>[],range:Selection|null,mode:'stats'):ReturnType<typeof selectionStats>;
export function selectedValues<T,P>(ctx:InteractionContext<T,P>,columns:readonly ResolvedGridColumn<T,P>[],range:Selection|null,mode:'tsv'):string;
export function selectedValues<T,P>(ctx:InteractionContext<T,P>,columns:readonly ResolvedGridColumn<T,P>[],range:Selection|null,mode:'stats'|'tsv'){
    if(!ctx.presentedCells) return mode==='stats'?selectionStats(ctx.rows,columns,range):selectionTsv(ctx.rows,columns,range);
    const cols=columns.map(c=>({id:c.id,width:c.width,getValue:(r:import('./types.js').PresentedRow<T>)=>r.kind==='data'?c.getValue?.(r.row):ctx.presentation?.values.get(r.id)?.get(c.id),
        getClipboardValue:(r:import('./types.js').PresentedRow<T>)=>r.kind==='data'?(c.getClipboardValue??c.getValue)?.(r.row):ctx.presentation?.values.get(r.id)?.get(c.id)}));
    return mode==='stats'?selectionStats(ctx.presentedCells.rows,cols,range):selectionTsv(ctx.presentedCells.rows,cols,range);
}
function selectionProps<T,P>(ctx:InteractionContext<T,P>,row:number,col:number,range:Selection|null,props:import('react').HTMLAttributes<HTMLTableCellElement>={}){
    const rect=range?bounds(range):null,multi=ctx.hasModule('range-selection');
    const selected=rect&&row>=rect.r0&&row<=rect.r1&&col>=rect.c0&&col<=rect.c1;
    return {...props,'data-pg-row':row,'data-pg-col':col,
        className:[props.className,multi&&'pg__range-cell',selected&&'pg__cell-selected',selected&&range?.focus.row===row&&range.focus.column===col&&'pg__cell-active'].filter(Boolean).join(' '),
        onPointerDown:(event:import('react').PointerEvent<HTMLTableCellElement>)=>{
            props.onPointerDown?.(event);
            if(event.defaultPrevented||event.button!==0||interactiveTarget(event.target))return;
            const point={row,column:col};event.preventDefault();focusViewport(ctx);
            setCellRange(ctx,{anchor:multi&&event.shiftKey&&range?range.anchor:point,focus:point},multi&&event.pointerType!=='touch'?{pointerId:event.pointerId}:null);
        }};
}
export function decorateSummaryCell<T,P>(id:string,columnId:string,ctx:InteractionContext<T,P>){
    const {columnIndex,range}=cellView(ctx),row=presentedIndex(ctx,'summary',id),col=columnIndex.get(columnId);
    return row===undefined||col===undefined?undefined:selectionProps(ctx,row,col,range);
}
export function decorateCells<T, P>(columns: readonly ResolvedGridColumn<T, P>[], ctx: InteractionContext<T, P>, id: string) {
    if (!ownsCells(ctx, id)) return columns;
    const { columnIndex, range } = cellView(ctx);
    return columns.map(column => {
        const col=columnIndex.get(column.id);
        if(col===undefined)return column;
        return {...column,cellProps:(cell:import('../types.js').CellContext<T,P>)=>{
            const props=column.cellProps?.(cell)??{};
            const row=ctx.presentedCells?presentedIndex(ctx,'data',cell.id):cell.index;
            return row===undefined?props:selectionProps(ctx,row,col,range,props);
        }};
    });
}
