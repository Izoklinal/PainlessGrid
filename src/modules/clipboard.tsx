import { useState } from 'react';
import type { ClipboardEvent } from 'react';
import type { GridMenuTarget, InteractionContext, ResolvedGridColumn } from '../modular/types.js';
import { bounds, selectionTsv, tsvValue } from '../engine/selection.js';
import { cellView, decorateCells, interactiveTarget } from '../modular/cells.js';
import './clipboard.css';

function text<T, P>(ctx: InteractionContext<T, P>, headers: boolean): string | null {
    const { range, columns } = cellView(ctx);
    if (!range) return null;
    const data = selectionTsv(ctx.rows, columns, range);
    if (!headers) return data;
    const { c0, c1 } = bounds(range);
    return columns.slice(c0, c1 + 1).map(c => tsvValue(c.label ?? c.id)).join('\t') + '\r\n' + data;
}
async function write(text: string) {
    if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(text); return; } catch { /* fallback */ }
    }
    const previous = document.activeElement;
    const field = document.createElement('textarea');
    field.value = text; field.style.position = 'fixed'; field.style.opacity = '0';
    document.body.append(field); field.select();
    try { if (!document.execCommand('copy')) throw new Error('Буфер обмена недоступен'); }
    finally { field.remove(); if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }); }
}
function CopyActions<T, P>({ ctx }: { ctx: InteractionContext<T, P> }) {
    const [notice, setNotice] = useState('');
    const copy = async (headers: boolean) => {
        const value = text(ctx, headers);
        if (value === null) return;
        try { await write(value); setNotice('Скопировано'); }
        catch { setNotice('Не удалось скопировать'); }
    };
    return <><button type="button" className="pg__selection-action" onClick={() => void copy(false)}>Копировать</button>
        <button type="button" className="pg__selection-action" onClick={() => void copy(true)}>Копировать с заголовками</button>
        {notice && <span aria-live="polite">{notice}</span>}</>;
}
export function createClipboardModule({ includeHeaders = false }: { includeHeaders?: boolean } = {}) {
    return Object.freeze({
        id: 'clipboard', focusable: true,
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>,target:GridMenuTarget) {
            const {columns,columnIndex,range}=cellView(ctx);
            const row=target.kind==='cell'?ctx.rowIndex.get(target.rowId):undefined;
            const col=target.kind==='cell'&&target.columnId!==undefined?columnIndex.get(target.columnId):undefined;
            const point=row!==undefined&&col!==undefined?{row,column:col}:null;
            return [
                ...(point?[{id:'cell',group:'Копирование',label:'Копировать ячейку',run:()=>write(selectionTsv(ctx.rows,columns,{anchor:point,focus:point}))}]:[]),
                {id:'range',group:'Копирование',label:'Копировать диапазон',disabled:!range,run:()=>write(text(ctx,false)??'')},
                {id:'headers',group:'Копирование',label:'Копировать с заголовками',disabled:!range,run:()=>write(text(ctx,true)??'')},
            ];
        },
        decorateInteractionColumns<T, P>(columns: readonly ResolvedGridColumn<T, P>[], ctx: InteractionContext<T, P>) {
            return decorateCells(columns, ctx, 'clipboard');
        },
        onCopy<T, P>(event: ClipboardEvent<HTMLDivElement>, ctx: InteractionContext<T, P>) {
            if (interactiveTarget(event.target)) return;
            const value = text(ctx, includeHeaders);
            if (value === null) return;
            event.clipboardData.setData('text/plain', value);
            event.preventDefault();
        },
        renderInteractionStatus<T, P>(ctx: InteractionContext<T, P>) {
            return cellView(ctx).range ? <CopyActions ctx={ctx} /> : null;
        },
    });
}
export const ClipboardModule = createClipboardModule();
