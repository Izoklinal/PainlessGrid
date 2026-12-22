import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FilterEditor } from './GridSettings.js';
import { FacetPicker } from './FacetPicker.js';
import type { Facet } from './engine/columns.js';
import { GridIcon } from './GridIcon.js';
import { activeClause } from './gridModel.js';
import type { ColumnFilter } from './gridModel.js';

export function FilterPopover({ label, anchor, filter, close, apply, load, manual }: {
    manual:boolean; load: () => Facet[]; label: string; anchor: HTMLElement; filter: ColumnFilter;
    close: () => void; apply: (filter: ColumnFilter) => void;
}) {
    const [draft, setDraft] = useState<ColumnFilter>(() => ({
        ...filter, clauses: filter.clauses.length ? filter.clauses.map(c => ({ ...c })) : [{ operator: 'contains', value: '' }],
    }));
    const [values, setValues] = useState(!manual && filter.selectedKeys !== undefined);
    const ref = useRef<HTMLDivElement>(null);
    const closeRef = useRef(close); closeRef.current = close;
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(330, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    const opensUp = below < 300 && above > below;
    const maxHeight = Math.max(100, Math.min(550, (opensUp ? above : below) - 12));
    useEffect(() => {
        ref.current?.querySelector<HTMLElement>('select,input')?.focus();
        const outside = (e: PointerEvent) => {
            if (e.target instanceof Node && !ref.current?.contains(e.target) && !anchor.contains(e.target)) closeRef.current();
        };
        const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); } };
        const scroll = (e: Event) => { if (!(e.target instanceof Node) || !ref.current?.contains(e.target)) closeRef.current(); };
        const resize = () => closeRef.current();
        document.addEventListener('pointerdown', outside);
        document.addEventListener('keydown', key);
        document.addEventListener('scroll', scroll, true);
        window.addEventListener('resize', resize);
        return () => {
            document.removeEventListener('pointerdown', outside);
            document.removeEventListener('keydown', key);
            document.removeEventListener('scroll', scroll, true);
            window.removeEventListener('resize', resize);
        };
    }, [anchor]);
    return createPortal(
        <div ref={ref} className="dg__filter-popover" role="dialog" aria-label={'Фильтр: ' + label}
            style={{ width, left, maxHeight, ...(opensUp ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) }}>
            <div className="dg__filter-popover-head"><strong>{label}</strong><button className="dg__icon-button" type="button" aria-label="Закрыть" onClick={close}><GridIcon name="close" /></button></div>
            {!manual && <div className="dg__facet-tabs">
                <button type="button" aria-pressed={!values} onClick={() => setValues(false)}>Условия{draft.clauses.some(activeClause) ? ' •' : ''}</button>
                <button type="button" aria-pressed={values} onClick={() => setValues(true)}>Значения{draft.selectedKeys ? ' •' : ''}</button>
            </div>}
            <div className="dg__filter-popover-body">
                {values ? <FacetPicker filter={draft} onChange={setDraft} load={load} /> : <FilterEditor filter={draft} onChange={setDraft} />}
            </div>
            <div className="dg__filter-popover-foot">
                <button type="button" onClick={close}>Отмена</button>
                <button type="button" className="dg__primary" onClick={() => apply({ ...draft, clauses: draft.clauses.filter(activeClause) })}>Применить</button>
            </div>
        </div>, document.body,
    );
}
