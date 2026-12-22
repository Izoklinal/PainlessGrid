import { useMemo, useState } from 'react';
import type { Facet } from './engine/columns.js';
import type { ColumnFilter } from './gridModel.js';

export function FacetPicker({ load, filter, onChange }: {
    load: () => Facet[]; filter: ColumnFilter; onChange: (next: ColumnFilter) => void;
}) {
    const [query, setQuery] = useState('');
    const [scroll, setScroll] = useState(0);
    const values = useMemo(load, [load]);
    const selected = useMemo(() => new Set(filter.selectedKeys ?? values.map(v => v.key)), [filter.selectedKeys, values]);
    const filtered = useMemo(() => {
        const q = query.trim().toLocaleLowerCase();
        return q ? values.filter(v => v.label.toLocaleLowerCase().includes(q)) : values;
    }, [query, values]);
    const first = Math.max(0, Math.min(filtered.length - 1, Math.floor(scroll / 30)) - 3);
    const update = (keys?: Set<string>) => {
        const next = { ...filter };
        if (keys) next.selectedKeys = [...keys];
        else delete next.selectedKeys;
        onChange(next);
    };
    return <div className="dg__facets">
        <input type="search" aria-label="Поиск по значениям" placeholder="Поиск по значениям"
            value={query} onChange={event => { setScroll(0); setQuery(event.target.value); }} />
        <div className="dg__line dg__wrap">
            <button type="button" onClick={() => update()}>Все</button>
            <button type="button" onClick={() => update(new Set())}>Снять все</button>
            {query && <button type="button" onClick={() => update(new Set(filtered.map(v => v.key)))}>Только найденные</button>}
            <span className="dg__muted">Выбрано {selected.size}</span>
        </div>
        <div className="dg__facet-list" key={query} onScroll={e => setScroll(e.currentTarget.scrollTop)}>
            {!filtered.length && <span className="dg__muted">Нет совпадений</span>}
            <div style={{ height: filtered.length * 30, position: 'relative' }}>
                {filtered.slice(first, first + 16).map((value, i) => (
                    <label className="dg__facet" key={value.key} style={{ top: (first + i) * 30 }} title={value.label}>
                        <input type="checkbox" checked={selected.has(value.key)} onChange={e => {
                            const keys = new Set(selected);
                            if (e.target.checked) keys.add(value.key); else keys.delete(value.key);
                            update(keys);
                        }} />
                        <span>{value.label}</span><small>{value.count}</small>
                    </label>
                ))}
            </div>
        </div>
    </div>;
}
