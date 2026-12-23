import type { InteractionContext, ResolvedGridColumn } from './types.js';
import type { CellCoordinate, IdentitySelection, Selection } from '../engine/selection.js';
import { bounds, resolveIdentitySelection } from '../engine/selection.js';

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
    const resolved = resolveIdentitySelection(state.range, ctx.rowIndex, columnIndex);
    const range = resolved && !ctx.hasModule('range-selection') ? { anchor: resolved.focus, focus: resolved.focus } : resolved;
    const identity = (point: CellCoordinate) => ({ rowId: ctx.getRowId(ctx.rows[point.row]), columnId: columns[point.column].id });
    return { columns, columnIndex, state, range, identity };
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
    return id === (ctx.hasModule('range-selection') ? 'range-selection' : ctx.hasModule('keyboard') ? 'keyboard' : 'clipboard');
}
export function decorateCells<T, P>(columns: readonly ResolvedGridColumn<T, P>[], ctx: InteractionContext<T, P>, id: string) {
    if (!ownsCells(ctx, id)) return columns;
    const { columnIndex, range } = cellView(ctx);
    const rect = range ? bounds(range) : null;
    const multi = ctx.hasModule('range-selection');
    return columns.map(column => {
        const col = columnIndex.get(column.id);
        if (col === undefined) return column;
        return { ...column, cellProps: (cell: import('../types.js').CellContext<T, P>) => {
            const props = column.cellProps?.(cell) ?? {};
            const selected = rect && cell.index >= rect.r0 && cell.index <= rect.r1 && col >= rect.c0 && col <= rect.c1;
            const active = selected && range?.focus.row === cell.index && range.focus.column === col;
            return {
                ...props, 'data-pg-row': cell.index, 'data-pg-col': col,
                className: [props.className, multi && 'pg__range-cell', selected && 'pg__cell-selected', active && 'pg__cell-active'].filter(Boolean).join(' '),
                onPointerDown: (event: import('react').PointerEvent<HTMLTableCellElement>) => {
                    props.onPointerDown?.(event);
                    if (event.defaultPrevented || event.button !== 0 || interactiveTarget(event.target)) return;
                    const point = { row: cell.index, column: col };
                    event.preventDefault();
                    focusViewport(ctx);
                    setCellRange(ctx, { anchor: multi && event.shiftKey && range ? range.anchor : point, focus: point },
                        multi && event.pointerType !== 'touch' ? { pointerId: event.pointerId } : null);
                },
            };
        }};
    });
}
