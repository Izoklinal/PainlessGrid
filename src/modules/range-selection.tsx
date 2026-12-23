import { useEffect, useMemo, useRef } from 'react';
import type { GridMenuTarget, InteractionContext, ResolvedGridColumn } from '../modular/types.js';
import { bounds, columnSelection, rowSelection } from '../engine/selection.js';
import { CELL_KEY, EMPTY_CELLS, cellView, decorateCells, decorateSummaryCell, ownsCells, presentedIndex, selectedValues, focusViewport, setCellRange } from '../modular/cells.js';
import './range-selection.css';

function DragController<T, P>({ ctx }: { ctx: InteractionContext<T, P> }) {
    const latest = useRef(ctx);
    latest.current = ctx;
    const drag = ctx.getInteractionState(CELL_KEY, EMPTY_CELLS).drag;
    const pointer = drag?.pointerId;
    useEffect(() => () => {
        latest.current.updateInteractionState(CELL_KEY, EMPTY_CELLS, previous => previous.drag ? { ...previous, drag: null } : previous);
    }, []);
    useEffect(() => {
        if (pointer === undefined) return;
        let point: { x: number; y: number } | null = null;
        let frame = 0;
        const update = (scroll: boolean) => {
            const c = latest.current, viewport = c.getTable()?.getElement();
            if (!point || !viewport) return;
            const { range, columns, rowCount } = cellView(c);
            if (!range) return;
            const rect = viewport.getBoundingClientRect();
            const header = viewport.querySelector('thead');
            const summaryHeight=Array.from(header?.querySelectorAll('.vt__summary-row')??[]).reduce((sum,r)=>sum+r.getBoundingClientRect().height,0);
            const headerBottom = viewport.querySelector('.vt__table--sticky-header') ? rect.top + (header?.getBoundingClientRect().height ?? 0)
                : header?.getBoundingClientRect().bottom ?? rect.top;
            const top = Math.max(rect.top, Math.min(rect.bottom, headerBottom-summaryHeight));
            const right = rect.left + viewport.clientWidth, bottom = rect.top + viewport.clientHeight;
            if (bottom <= top + 1 || right <= rect.left + 1) return;
            const delta = (value: number, min: number, max: number) => value < min + 22 ? -Math.min(40, min + 22 - value) : value > max - 22 ? Math.min(40, value - max + 22) : 0;
            if (scroll) viewport.scrollBy(delta(point.x, rect.left, right), delta(point.y, top, bottom));
            const tableBounds = viewport.querySelector('table')?.getBoundingClientRect();
            const x = Math.max(rect.left + 2, Math.min(right - 2, (tableBounds?.right ?? right) - 2, point.x));
            const y = Math.max(top + 1, Math.min(bottom - 2, (tableBounds?.bottom ?? bottom) - 2, point.y));
            const cell = viewport.ownerDocument.elementFromPoint(x, y)?.closest<HTMLElement>(':is(td,th)[data-pg-row][data-pg-col]');
            if (!cell || !viewport.contains(cell)) return;
            const row = Number(cell.dataset.pgRow), column = Number(cell.dataset.pgCol);
            if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || row >= rowCount || column < 0 || column >= columns.length) return;
            if (range.focus.row !== row || range.focus.column !== column)
                setCellRange(c, { anchor: range.anchor, focus: { row, column } }, drag);
        };
        const tick = () => { update(true); frame = requestAnimationFrame(tick); };
        const move = (e: PointerEvent) => { if (e.pointerId === pointer) { point = { x: e.clientX, y: e.clientY }; } };
        const end = (e: PointerEvent) => {
            if (e.pointerId !== pointer) return;
            if (e.type === 'pointerup') { point = { x: e.clientX, y: e.clientY }; update(false); }
            stop();
        };
        const stop = () => latest.current.updateInteractionState(CELL_KEY, EMPTY_CELLS, previous => ({ ...previous, drag: null }));
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
        window.addEventListener('blur', stop);
        frame = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
            window.removeEventListener('blur', stop);
        };
    }, [pointer, drag]);
    return null;
}
const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 });
export const RangeSelectionModule = Object.freeze({
    id: 'range-selection', focusable: true, summaryCellProps<T,P>(id:string,columnId:string,ctx:InteractionContext<T,P>){return ownsCells(ctx,'range-selection')?decorateSummaryCell(id,columnId,ctx):undefined;},
    contextMenuItems<T,P>(ctx:InteractionContext<T,P>,target:GridMenuTarget) {
        const {columns,columnIndex,range,rowCount}=cellView(ctx);
        const row=target.kind==='cell'?presentedIndex(ctx,'data',target.rowId):target.kind==='summary'?presentedIndex(ctx,'summary',target.summaryId):undefined;
        const col=target.kind!=='table'&&target.columnId!==undefined?columnIndex.get(target.columnId):undefined;
        const choose=(next:import('../engine/selection.js').Selection|null)=>{setCellRange(ctx,next);focusViewport(ctx);};
        return [
            ...(row===undefined?[]:[{id:'row',group:'Выделение',label:'Выделить всю строку',disabled:!columns.length,run:()=>choose(rowSelection(row,rowCount,columns.length))}]),
            ...(col===undefined?[]:[{id:'column',group:'Выделение',label:'Выделить весь столбец',disabled:!rowCount,run:()=>choose(columnSelection(col,rowCount,columns.length))}]),
            {id:'all',group:'Выделение',label:'Выделить все ячейки',disabled:!rowCount||!columns.length,
                run:()=>choose(rowCount&&columns.length?{anchor:{row:0,column:0},focus:{row:rowCount-1,column:columns.length-1}}:null)},
            {id:'clear',group:'Выделение',label:'Снять диапазон',disabled:!range,run:()=>choose(null)},
        ];
    },
    decorateInteractionColumns<T, P>(columns: readonly ResolvedGridColumn<T, P>[], ctx: InteractionContext<T, P>) {
        return decorateCells(columns, ctx, 'range-selection');
    },
    renderInteraction<T, P>(ctx: InteractionContext<T, P>) { return <DragController ctx={ctx} />; },
    renderInteractionStatus<T, P>(ctx: InteractionContext<T, P>) { return <RangeStatus ctx={ctx} />; },
});
function RangeStatus<T, P>({ ctx }: { ctx: InteractionContext<T, P> }) {
        const { range, state, columns, rowCount } = cellView(ctx);
        // The data/query references stay stable during interaction. Recompute
        // raw values only when the effective selection or query changes.
        const stats = useMemo(() => state.drag || !range ? null : selectedValues(ctx, columns, range,'stats'),
            [ctx.rows, ctx.columns, ctx.presentedCells, ctx.presentation, state.range, state.drag, range?.anchor.row, range?.anchor.column, range?.focus.row, range?.focus.column]);
        if (!range) return null;
        const b = bounds(range), count = (b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1);
        const choose = (next: import('../engine/selection.js').Selection | null) => { setCellRange(ctx, next); focusViewport(ctx); };
        return <>
            <span>Ячеек: {nf.format(count)}</span>
            {stats && <><span>Непустых: {nf.format(stats.nonEmpty)}</span>{stats.numbers > 0 && <>
                <span>Сумма: {nf.format(stats.sum)}</span><span>Среднее: {nf.format(stats.average!)}</span>
                <span>Мин: {nf.format(stats.min!)}</span><span>Макс: {nf.format(stats.max!)}</span>
            </>}</>}
            <button type="button" className="pg__selection-action" onClick={() => choose(rowSelection(range.focus.row, rowCount, columns.length))}>Выделить строку</button>
            <button type="button" className="pg__selection-action" onClick={() => choose(columnSelection(range.focus.column, rowCount, columns.length))}>Выделить столбец</button>
            <button type="button" className="pg__selection-action" onClick={() => choose(null)}>Снять диапазон</button>
        </>;
}
