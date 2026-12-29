import { useLayoutEffect, useMemo, useRef } from 'react';
import type { RowId } from '../types.js';
import type { GridMenuTarget, InteractionContext, ResolvedGridColumn } from '../modular/types.js';
import { rowIdRange, toggleRowIds } from '../engine/selection.js';
import './row-selection.css';

export interface RowSelectionOptions {
    /** Controlled mode: pass the updated set on each change. */
    selectedIds?: ReadonlySet<RowId>;
    defaultSelectedIds?: ReadonlySet<RowId>;
    onSelectedIdsChange?: (ids: ReadonlySet<RowId>) => void;
    multiple?: boolean;
}
interface RowSelectionState { ids: ReadonlySet<RowId>; anchor: RowId | null }
const empty: RowSelectionState = { ids: new Set(), anchor: null };
const KEY = 'pg.row-selection';
const COLUMN_ID = '__pg_row_selection__';
function Checkbox({ label, checked, partial = false, change, disabled = false }: {
    label: string; checked: boolean; partial?: boolean; change: (checked: boolean, shift: boolean) => void; disabled?: boolean;
}) {
    const ref = useRef<HTMLInputElement>(null);
    useLayoutEffect(() => { if (ref.current) ref.current.indeterminate = partial; }, [partial]);
    return <input ref={ref} type="checkbox" className="pg__row-checkbox" aria-label={label} checked={checked}
        disabled={disabled} onChange={event => change(event.target.checked, Boolean((event.nativeEvent as MouseEvent).shiftKey))} />;
}
function AllRowsCheckbox<T, P>({ ctx, selected, commit }: {
    ctx: InteractionContext<T, P>; selected: ReadonlySet<RowId>; commit: (ids: ReadonlySet<RowId>) => void;
}) {
    const visibleSelected = useMemo(() => {
        let count = 0;
        for (const id of selected) if (ctx.rowIndex.has(id)) count++;
        return count;
    }, [selected, ctx.rowIndex]);
    const all = ctx.rows.length > 0 && visibleSelected === ctx.rows.length;
    return <Checkbox label="Выделить все отфильтрованные строки" checked={all}
        partial={visibleSelected > 0 && !all} disabled={!ctx.rows.length}
        change={checked => commit(toggleRowIds(selected, ctx.rows.map(ctx.getRowId), checked))} />;
}
export function createRowSelectionModule(options: RowSelectionOptions = {}) {
    const fallback: RowSelectionState = { ids: options.defaultSelectedIds ?? empty.ids, anchor: null };
    const read = <T, P>(ctx: InteractionContext<T, P>) => ctx.getInteractionState(KEY, fallback);
    const ids = <T, P>(ctx: InteractionContext<T, P>) => options.selectedIds ?? read(ctx).ids;
    const commit = <T, P>(ctx: InteractionContext<T, P>, next: ReadonlySet<RowId>, anchor: RowId | null) => {
        ctx.updateInteractionState(KEY, fallback, () => ({ ids: next, anchor }));
        options.onSelectedIdsChange?.(next);
    };
    return Object.freeze({
        id: 'row-selection',
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>, target:GridMenuTarget) {
            const selected=ids(ctx);
            const id=target.kind==='cell'?target.rowId:undefined;
            return [
                ...(id===undefined?[]:[{id:'row',group:'Строка',label:'Выбрать строку',checked:selected.has(id),
                    run:()=>commit(ctx,options.multiple===false?(selected.has(id)?new Set<RowId>():new Set([id])):toggleRowIds(selected,[id],!selected.has(id)),id)}]),
                ...(options.multiple===false?[]:[{id:'all',group:'Строка',label:'Выбрать все отфильтрованные строки',disabled:!ctx.rows.length,
                    run:()=>commit(ctx,toggleRowIds(selected,ctx.rows.map(ctx.getRowId),true),null)}]),
                {id:'clear',group:'Строка',label:'Снять выбор строк',disabled:!selected.size,run:()=>commit(ctx,new Set(),null)},
            ];
        },
        decorateInteractionColumns<T, P>(columns: readonly ResolvedGridColumn<T, P>[], ctx: InteractionContext<T, P>): readonly ResolvedGridColumn<T, P>[] {
            if (columns.some(c => c.id === COLUMN_ID)) throw new Error('PainlessGrid: reserved column ID ' + COLUMN_ID);
            const selected = ids(ctx), anchor = read(ctx).anchor;
            return [{
                id: COLUMN_ID, width: 42, pin: 'left', align: 'center', label: 'Выделение', sortable: false, filterable: false, resizable: false,
                header: options.multiple === false ? null : <AllRowsCheckbox ctx={ctx} selected={selected}
                    commit={next => commit(ctx, next, null)} />,
                renderCell: ({ id, index }) => <Checkbox label={'Выделить строку ' + String(id)} checked={selected.has(id)} change={(checked, shift) => {
                    const presented=ctx.presentedCells;
                    const start=anchor===null?undefined:presented?presented.index.get(JSON.stringify(['data',anchor])):ctx.rowIndex.get(anchor);
                    const end=presented?presented.index.get(JSON.stringify(['data',id])):ctx.rowIndex.get(id)??index;
                    const affected=shift&&start!==undefined&&end!==undefined
                        ? presented ? presented.rows.slice(Math.min(start,end),Math.max(start,end)+1).flatMap(r=>r.kind==='data'?[r.id]:[])
                            : rowIdRange(ctx.rows,ctx.getRowId,start,end) : [id];
                    const next = options.multiple === false ? (checked ? new Set([id]) : new Set<RowId>())
                        : toggleRowIds(selected, affected, checked);
                    commit(ctx, next, shift && start !== undefined ? anchor : id);
                }} />,
            }, ...columns];
        },
        rowProps<T, P>(row: import('../types.js').RowContext<T, P>, ctx: InteractionContext<T, P>) {
            return ids(ctx).has(row.id) ? { className: 'pg__row-selected' } : {};
        },
        renderInteractionStatus<T, P>(ctx: InteractionContext<T, P>) {
            const selected = ids(ctx);
            return <><span>Выбрано строк: {selected.size}</span>{selected.size > 0 &&
                <button type="button" className="pg__selection-action" onClick={() => commit(ctx, new Set(), null)}>Снять выбор строк</button>}</>;
        },
    });
}
export const RowSelectionModule = createRowSelectionModule();
