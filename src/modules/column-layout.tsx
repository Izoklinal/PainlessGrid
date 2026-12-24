import { versionedPreset } from '../modular/presetContract.js';
import { useEffect, useRef, useState } from 'react';
import type { ModuleContext, InteractionContext } from '../modular/types.js';
import { applyColumnLayout, clampColumnWidth, emptyColumnLayout, moveLayoutColumn, patchColumnLayout, readColumnLayout } from '../engine/columnLayout.js';
import type { ColumnLayoutState, ColumnLayoutOverride } from '../engine/columnLayout.js';
import { buildColumnModel } from '../model.js';
import { columnAtPoint, columnPreviewOffsets, dragStarted } from '../headerGestures.js';
import { captureColumn } from '../ColumnDragPreview.js';
import './column-layout.css';

export type { ColumnLayoutState, ColumnLayoutOverride } from '../engine/columnLayout.js';
export interface ColumnLayoutOptions {
    /** Unique per logical grid. No persistence unless explicitly supplied. */
    storageKey?: string;
    initialState?: ColumnLayoutState;
    state?: ColumnLayoutState;
    onChange?: (state: ColumnLayoutState) => void;
    onStorageError?: (error: unknown) => void;
}
type Change = (next: ColumnLayoutState) => void;

function ColumnPanel<T, P>({ ctx, state, change }: { ctx: ModuleContext<T,P>; state: ColumnLayoutState; change: Change }) {
    const [open, setOpen] = useState(false);
    const host = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (!open) return;
        host.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
        const outside = (e: PointerEvent) => { if (!host.current?.contains(e.target as Node)) setOpen(false); };
        const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); trigger.current?.focus(); } };
        document.addEventListener('pointerdown', outside);
        document.addEventListener('keydown', key);
        return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
    }, [open]);
    return <div className="pg__columns-host" ref={host}>
        <button ref={trigger} type="button" className="pg__columns-trigger" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(v => !v)}>Колонки</button>
        {open && <div className="pg__columns-panel" role="dialog" aria-label="Управление колонками">
            <div className="pg__columns-heading"><strong>Колонки</strong><span>{ctx.columns.filter(c=>!c.hidden).length} из {ctx.columns.length}</span><button type="button" aria-label="Закрыть колонки" onClick={() => { setOpen(false); trigger.current?.focus(); }}>×</button></div>
            <ColumnPanelContent ctx={ctx} state={state} change={change}/>
        </div>}
    </div>;
}

function ColumnPanelContent<T,P>({ctx,state,change}:{ctx:ModuleContext<T,P>;state:ColumnLayoutState;change:Change}) {
    const [search,setSearch]=useState('');
    const all = ctx.columns;
    const visible = all.filter(c => !c.hidden).length;
    const categoryOf = (c: typeof all[number]) => c.category || c.group || 'Без категории';
    const groups = new Map<string, typeof all[number][]>();
    for (const c of all) {
        const label = categoryOf(c);
        if (!((c.label ?? c.id) + ' ' + label + ' ' + c.id).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())) continue;
        const items = groups.get(label) ?? [];
        if (!groups.has(label)) groups.set(label, items);
        items.push(c);
    }
    const patch = (ids: string[], update: Omit<ColumnLayoutOverride,'id'>) => change(patchColumnLayout(state, ids, update));
    const setVisibility = (ids: string[], hidden: boolean) => {
        const eligible = ids.filter(id => all.some(c => c.id === id && c.hideable !== false));
        // Never allow an interactive action to hide the last visible data column.
        if (hidden && all.every(c => c.hidden || eligible.includes(c.id))) return;
        patch(eligible, { hidden });
    };
    const move = (id: string, delta: number) => {
        const index = all.findIndex(c => c.id === id);
        const target = all[index + delta];
        if (target) change(moveLayoutColumn(ctx.sourceColumns, state, id, target.id, delta > 0));
    };
    return <div className="pg__columns-content">
            <input type="search" aria-label="Поиск колонок" placeholder="Поиск по названию или категории" value={search} onChange={e => setSearch(e.target.value)} />
            <div className="pg__columns-actions">
                <button type="button" onClick={() => setVisibility(all.map(c => c.id), false)}>Показать все</button>
                <button type="button" onClick={() => change(emptyColumnLayout)}>Сбросить колонки</button>
            </div>
            <div className="pg__columns-list">
            {[...groups].map(([category, items]) => <section key={category}>
                <div className="pg__columns-category"><strong>{category}</strong>
                    <button type="button" onClick={() => setVisibility(all.filter(c=>categoryOf(c)===category).map(c=>c.id), false)} aria-label={'Показать группу: ' + category}>Показать</button>
                    <button type="button" disabled={!all.some(c => !c.hidden && (categoryOf(c)!==category || c.hideable === false))} onClick={() => setVisibility(all.filter(c=>categoryOf(c)===category).map(c=>c.id), true)} aria-label={'Скрыть группу: ' + category}>Скрыть</button>
                </div>
                {items.map(c => {
                    const label = c.label ?? c.id, index = all.indexOf(c);
                    return <div key={c.id} className="pg__columns-item">
                        <label title={label}><input type="checkbox" aria-label={'Показать: ' + label} checked={!c.hidden} disabled={c.hideable === false || (!c.hidden && visible === 1)} onChange={e => setVisibility([c.id], !e.target.checked)} /><span>{label}</span></label>
                        <select aria-label={'Закрепление: ' + label} value={c.pin ?? ''} onChange={e => patch([c.id], {pin: e.target.value === 'left' ? 'left' : e.target.value === 'right' ? 'right' : null})}>
                            <option value="">Нет</option><option value="left">Слева</option><option value="right">Справа</option>
                        </select>
                        <button type="button" disabled={index === 0} title="Переместить раньше" aria-label={'Раньше: ' + label} onClick={() => move(c.id, -1)}>↑</button>
                        <button type="button" disabled={index === all.length - 1} title="Переместить позже" aria-label={'Позже: ' + label} onClick={() => move(c.id, 1)}>↓</button>
                    </div>;
                })}
            </section>)}
            {groups.size === 0 && <div className="pg__columns-empty">Колонки не найдены</div>}
            </div>
    </div>;
}

function DragController<T,P>({ ctx, state, change }: { ctx: InteractionContext<T,P>; state: ColumnLayoutState; change: Change }) {
    const latest = useRef({ ctx, state, change });
    latest.current = { ctx, state, change };
    useEffect(() => {
        const viewport = latest.current.ctx.getTable()?.getElement();
        if (!viewport) return;
        let cancel: (() => void) | undefined;
        let suppressClick = false;
        const click = (e: MouseEvent) => {
            if (suppressClick && e.detail > 0 && viewport.contains(e.target as Node)) { e.stopImmediatePropagation(); e.preventDefault(); suppressClick = false; }
        };
        const clearClick = () => { suppressClick = false; };
        const down = (e: PointerEvent) => {
            if (e.button !== 0 || !e.isPrimary || cancel || !(e.target instanceof Element)) return;
            const header = e.target.closest<HTMLElement>('th[data-pg-layout-id]');
            if (!header || !viewport.contains(header)) return;
            // Sorting button covers the header; a click must still sort. All other controls keep native interaction.
            const control = e.target.closest('button,input,select,textarea,a,[role="button"],[contenteditable="true"],[data-pg-interactive]');
            if (control && !control.classList.contains('pg__sort')) return;
            const source = header.dataset.pgLayoutId!;
            const startX = e.clientX, startY = e.clientY, pointer = e.pointerId;
            let x = startX, y = startY, frame = 0, active = false;
            let ghost: HTMLDivElement | null = null, snapshot: ReturnType<typeof captureColumn> = null;
            let destination: { id: string; after: boolean } | null = null;
            let lastKey = '';
            const cleanup = () => {
                cancelAnimationFrame(frame);
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', end);
                window.removeEventListener('pointercancel', abort);
                window.removeEventListener('keydown', key);
                window.removeEventListener('blur', cleanup);
                ghost?.remove();
                if (active) {
                    latest.current.ctx.setColumnPreview(undefined);
                    viewport.classList.remove('pg__columns-dragging');
                    suppressClick = true;
                    // Escape can cancel before pointerup. Suppress its click until a new pointer gesture.
                }
                cancel = undefined;
            };
            const update = () => {
                if (!active || !snapshot || !ghost) return;
                const c = latest.current.ctx, info = c.getTable()?.getColumnLayout?.();
                if (!info) return;
                const rect = viewport.getBoundingClientRect();
                const localX = x - rect.left - viewport.clientLeft;
                const w = viewport.clientWidth;
                ghost.style.left = Math.max(0, Math.min(window.innerWidth - snapshot.width, x - snapshot.grabOffset)) + 'px';
                if (y >= rect.top && y <= rect.bottom) {
                    // Scroll at the edge of the scrollable band, but allow dropping on pinned columns.
                    if (localX >= info.model.leftWidth && localX <= w - info.model.rightWidth) {
                        if (localX < info.model.leftWidth + 24) viewport.scrollLeft -= 24;
                        else if (localX > w - info.model.rightWidth - 24) viewport.scrollLeft += 24;
                    }
                    const hit = columnAtPoint(info.model, localX, w, viewport.scrollLeft);
                    if (hit && c.columns.some(col => col.id === hit.position.column.id)) {
                        destination = hit.position.column.id === source ? null : { id: hit.position.column.id, after: hit.after };
                    } else destination = null;
                } else destination = null;
                const key = destination ? JSON.stringify([destination.id, destination.after, w, viewport.scrollLeft]) : 'source';
                if (key !== lastKey) {
                    lastKey = key;
                    const old = info.model.positions.map(p => p.column);
                    const next = [...old];
                    if (destination) {
                        const from = next.findIndex(col => col.id === source);
                        if (from < 0) { cleanup(); return; }
                        const moving = { ...next.splice(from,1)[0] };
                        const target = next.findIndex(col => col.id === destination!.id);
                        const pin = next[target]?.pin;
                        if (pin) moving.pin = pin; else delete moving.pin;
                        next.splice(target + Number(destination.after), 0, moving);
                    }
                    const model = buildColumnModel(next, w, info.minScrollableWidth);
                    c.setColumnPreview({ offsets: columnPreviewOffsets(info.model, model, w, viewport.scrollLeft), sourceId: source, hideSource: true });
                }
                frame = requestAnimationFrame(update);
            };
            const move = (ev: PointerEvent) => {
                if (ev.pointerId !== pointer) return;
                x = ev.clientX; y = ev.clientY;
                if (!active && dragStarted(startX, startY, x, y)) {
                    snapshot = captureColumn(viewport, source, startX);
                    if (!snapshot) { cleanup(); return; }
                    active = true;
                    viewport.classList.add('pg__columns-dragging');
                    ghost = document.createElement('div'); ghost.className = 'pg__column-ghost';
                    ghost.setAttribute('aria-hidden', 'true');
                    snapshot.node.className = 'pg__column-ghost-content';
                    ghost.append(snapshot.node); document.body.append(ghost);
                    Object.assign(ghost.style, { top: snapshot.top+'px', width: snapshot.width+'px', height: snapshot.height+'px' });
                    update();
                }
                if (active) ev.preventDefault();
            };
            const end = (ev: PointerEvent) => {
                if (ev.pointerId !== pointer) return;
                x = ev.clientX; y = ev.clientY;
                if (active) { cancelAnimationFrame(frame); update(); }
                const target = destination, current = latest.current;
                cleanup();
                if (active && target) current.change(moveLayoutColumn(current.ctx.sourceColumns, current.state, source, target.id, target.after));
            };
            const abort = (ev: PointerEvent) => { if (ev.pointerId === pointer) cleanup(); };
            const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cleanup(); } };
            cancel = cleanup;
            window.addEventListener('pointermove', move, { passive: false });
            window.addEventListener('pointerup', end);
            window.addEventListener('pointercancel', abort);
            window.addEventListener('keydown', key);
            window.addEventListener('blur', cleanup);
        };
        viewport.addEventListener('pointerdown', down);
        window.addEventListener('pointerdown', clearClick, true);
        window.addEventListener('click', click, true);
        return () => { cancel?.(); window.removeEventListener('pointerdown', clearClick, true); viewport.removeEventListener('pointerdown', down); window.removeEventListener('click', click, true); };
    }, []);
    return null;
}

export function createColumnLayoutModule(options: ColumnLayoutOptions = {}) {
    let fallback = readColumnLayout(options.initialState) ?? emptyColumnLayout;
    if (options.storageKey && options.state === undefined) {
        try {
            const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(options.storageKey) : null;
            if (saved) fallback = readColumnLayout(JSON.parse(saved)) ?? fallback;
        } catch { /* Missing/invalid/unavailable storage: use initial state. */ }
    }
    const read = <T,P>(ctx: ModuleContext<T,P>) => options.state ?? ctx.getState(fallback);
    const change = <T,P>(ctx: ModuleContext<T,P>, next: ColumnLayoutState) => {
        if (options.state === undefined) {
            ctx.updateState(fallback, () => next);
            if (options.storageKey) {
                try { localStorage.setItem(options.storageKey, JSON.stringify(next)); fallback = next; }
                catch (err) { options.onStorageError?.(err); }
            }
        }
        options.onChange?.(next);
    };
    return Object.freeze({
        preset<T,P>(ctx:InteractionContext<T,P>){return versionedPreset(read(ctx),(raw:unknown)=>{const s=readColumnLayout(raw);if(!s)throw new Error('Некорректный макет колонок.');return s;},next=>change(ctx,next),options.state!==undefined&&!options.onChange);},
        id: 'column-layout',
        layoutColumns<T,P>(ctx: ModuleContext<T,P>) { return applyColumnLayout(ctx.columns, read(ctx)); },
        resizeColumn<T,P>(ctx: ModuleContext<T,P>, id: string, width: number) {
            if (ctx.sourceColumns.some(c => c.id === id && c.resizable !== false) && Number.isFinite(width))
                change(ctx, patchColumnLayout(read(ctx), [id], { width: clampColumnWidth(width) }));
        },
        decorateColumns<T,P>(ctx: ModuleContext<T,P>) {
            return ctx.columns.map(c => ({
                ...c,
                headerProps: { ...c.headerProps, 'data-pg-layout-id': c.id, 'data-dg-header-id': c.id },
                cellProps: (cell: import('../types.js').CellContext<T,P>) => ({ ...c.cellProps?.(cell), 'data-dg-column-id': c.id }),
            }));
        },
        renderToolbar<T,P>(ctx: ModuleContext<T,P>) { return ctx.hasModule('settings') ? null : <ColumnPanel ctx={ctx} state={read(ctx)} change={next => change(ctx,next)} />; },
        settingsTabs<T,P>(ctx: InteractionContext<T,P>) {return [{id:'columns',label:'Колонки',render:()=> <ColumnPanelContent ctx={ctx} state={read(ctx)} change={next=>change(ctx,next)}/>}];},
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>, target:import('../modular/types.js').GridMenuTarget) {
            const col=target.kind==='table'?undefined:ctx.columns.find(c=>c.id===target.columnId);
            const patch=(p:Omit<ColumnLayoutOverride,'id'>)=>{if(col)change(ctx,patchColumnLayout(read(ctx),[col.id],p));};
            return [
                ...(col ? [
                    {id:'hide',group:'Колонки',label:'Скрыть столбец',disabled:col.hideable===false||ctx.columns.filter(c=>!c.hidden).length<=1,run:()=>patch({hidden:true})},
                    {id:'pin-left',group:'Колонки',label:'Закрепить слева',checked:col.pin==='left',run:()=>patch({pin:col.pin==='left'?null:'left'})},
                    {id:'pin-right',group:'Колонки',label:'Закрепить справа',checked:col.pin==='right',run:()=>patch({pin:col.pin==='right'?null:'right'})},
                ] : []),
                {id:'show-all',group:'Колонки',label:'Показать все столбцы',run:()=>change(ctx,patchColumnLayout(read(ctx),ctx.columns.filter(c=>c.hideable!==false).map(c=>c.id),{hidden:false}))},
                {id:'reset',group:'Колонки',label:'Сбросить колонки',run:()=>change(ctx,emptyColumnLayout)},
            ];
        },
        renderInteraction<T,P>(ctx: InteractionContext<T,P>) { return <DragController ctx={ctx} state={read(ctx)} change={next => change(ctx,next)} />; },
    });
}
export const ColumnLayoutModule = createColumnLayoutModule();
