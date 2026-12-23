import type { KeyboardEvent } from 'react';
import type { InteractionContext, ResolvedGridColumn } from '../modular/types.js';
import { columnSelection, nextCell, rowSelection } from '../engine/selection.js';
import { cellView, decorateCells, interactiveTarget, setCellRange } from '../modular/cells.js';
import './keyboard.css';

export const KeyboardModule = Object.freeze({
    id: 'keyboard', focusable: true,
    decorateInteractionColumns<T, P>(columns: readonly ResolvedGridColumn<T, P>[], ctx: InteractionContext<T, P>) {
        return decorateCells(columns, ctx, 'keyboard');
    },
    onKeyDown<T, P>(event: KeyboardEvent<HTMLDivElement>, ctx: InteractionContext<T, P>) {
        if (interactiveTarget(event.target) || event.altKey || event.nativeEvent.isComposing) return;
        const { range, columns } = cellView(ctx);
        if (!ctx.rows.length || !columns.length) return;
        const multi = ctx.hasModule('range-selection'), control = event.ctrlKey || event.metaKey;
        if (event.key === 'Escape' && range) { event.preventDefault(); setCellRange(ctx, null); return; }
        if (multi && control && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            setCellRange(ctx, { anchor: { row: 0, column: 0 }, focus: { row: ctx.rows.length - 1, column: columns.length - 1 } });
            return;
        }
        if (multi && range && event.key === ' ' && (event.shiftKey || control)) {
            event.preventDefault();
            setCellRange(ctx, control ? columnSelection(range.focus.column, ctx.rows.length, columns.length)
                : rowSelection(range.focus.row, ctx.rows.length, columns.length));
            return;
        }
        const viewport = ctx.getTable()?.getElement();
        const header = viewport?.querySelector('thead')?.getBoundingClientRect().height ?? 0;
        const rowHeight = viewport?.querySelector('.vt__row')?.getBoundingClientRect().height || 32;
        const page = Math.max(1, Math.floor(((viewport?.clientHeight ?? rowHeight) - header) / rowHeight));
        const first = { row: 0, column: 0 };
        const target = nextCell(range?.focus ?? first, event.key, ctx.rows.length, columns.length, page, control);
        if (!target) return;
        const point = !range && !control && /^Arrow/.test(event.key) ? first : target;
        event.preventDefault();
        setCellRange(ctx, { anchor: multi && event.shiftKey && range ? range.anchor : point, focus: point });
        ctx.getTable()?.scrollToRow(ctx.getRowId(ctx.rows[point.row]));
        ctx.getTable()?.scrollToColumn(columns[point.column].id);
    },
});
