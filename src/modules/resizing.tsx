import { useRef, useState } from 'react';
import type { GridMenuTarget, ModuleContext, ResolvedGridColumn } from '../modular/types.js';
import './resizing.css';

const EMPTY: ReadonlyMap<string, number> = new Map();
const clamp = (width: number) => Math.max(48, Math.min(1200, Math.round(width)));
function ResizeHandle({ label, width, commit }: { label: string; width: number; commit: (width: number) => void }) {
    const drag = useRef<{ pointer: number; x: number; width: number } | null>(null);
    const [preview, setPreview] = useState(0);
    return <button type="button" className="pg__resize" aria-label={'Ширина: ' + label} title="Перетащите для изменения ширины"
        style={{ transform: preview ? `translateX(${preview}px)` : undefined }}
        onPointerDown={e => {
            if (e.button !== 0 || drag.current) return;
            e.stopPropagation();
            const actual = e.currentTarget.closest('th')?.getBoundingClientRect().width ?? width;
            drag.current = { pointer: e.pointerId, x: e.clientX, width: actual };
            e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
            const d = drag.current;
            if (d?.pointer === e.pointerId) setPreview(clamp(d.width + e.clientX - d.x) - d.width);
        }}
        onPointerUp={e => {
            const d = drag.current;
            if (d?.pointer !== e.pointerId) return;
            drag.current = null; setPreview(0);
            if (e.clientX !== d.x) commit(clamp(d.width + e.clientX - d.x));
        }}
        onLostPointerCapture={() => { drag.current = null; setPreview(0); }}
        onPointerCancel={() => { drag.current = null; setPreview(0); }}
        onKeyDown={e => {
            if (e.key === 'Escape' && drag.current) {
                const pointer = drag.current.pointer;
                drag.current = null; setPreview(0);
                if (e.currentTarget.hasPointerCapture(pointer)) e.currentTarget.releasePointerCapture(pointer);
                e.preventDefault();
            }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                const actual = e.currentTarget.closest('th')?.getBoundingClientRect().width ?? width;
                commit(clamp(actual + (e.key === 'ArrowRight' ? 10 : -10)));
            }
        }} />;
}

export const ResizingModule = Object.freeze({
    id: 'resizing', preset: 'width-map' as const,
    contextMenuItems<T,P>(ctx:ModuleContext<T,P>,target:GridMenuTarget) {
        const column=target.kind==='header'?ctx.columns.find(c=>c.id===target.columnId&&c.resizable!==false):undefined;
        if(!column)return [];
        const resize=(delta:number)=>{
            const width=clamp(column.width+delta);
            if(ctx.resizeColumn)ctx.resizeColumn(column.id,width);
            else ctx.updateState(EMPTY,previous=>new Map(previous).set(column.id,width));
        };
        return [
            {id:'wider',group:'Колонки',label:'Увеличить ширину (+20 px)',disabled:column.width>=1200,run:()=>resize(20)},
            {id:'narrower',group:'Колонки',label:'Уменьшить ширину (−20 px)',disabled:column.width<=48,run:()=>resize(-20)},
            ...(!ctx.resizeColumn?[{id:'reset',group:'Колонки',label:'Сбросить ширину',disabled:!ctx.getState(EMPTY).has(column.id),
                run:()=>ctx.updateState(EMPTY,previous=>{const next=new Map(previous);next.delete(column.id);return next;})}]:[]),
        ];
    },
    decorateColumns<T, P>(ctx: ModuleContext<T, P>): readonly ResolvedGridColumn<T, P>[] {
        const widths = ctx.resizeColumn ? EMPTY : ctx.getState(EMPTY);
        return ctx.columns.map(column => {
            if (column.resizable === false) return column;
            const width = widths.get(column.id) ?? column.width;
            return {
                ...column, width,
                ...(widths.has(column.id) ? { grow: 0 } : {}),
                headerAdornment: <>{column.headerAdornment}<ResizeHandle label={column.label ?? column.id} width={width}
                    commit={next => ctx.resizeColumn ? ctx.resizeColumn(column.id, next) : ctx.updateState(EMPTY, previous => new Map(previous).set(column.id, next))} /></>,
            };
        });
    },
});
