import { own, valueText, totalRows, valueKey, buildGridView, allFilteredRows } from '../gridModel.js';
import type { GridLayoutColumn, ColumnOverride, GridState, DataColumn, GridValue, TotalScope } from '../gridModel.js';

/** Collapse is a view operation. Never overwrite manual column visibility. */
export function foldColumns<C extends GridLayoutColumn>(columns: readonly C[], collapsed: readonly string[] = []) {
    const seen = new Set<string>(), foldable = new Set<string>(), folded = new Set(collapsed);
    const items = columns.map(c => {
        if (!c.group || c.hidden) return c;
        if (!seen.has(c.group)) { seen.add(c.group); return c; }
        if (c.hideable === false) return c;
        foldable.add(c.group);
        return folded.has(c.group) ? { ...c, hidden: true } : c;
    });
    return { items, foldable };
}

export function patchColumns(state: GridState, ids: readonly string[], patch: ColumnOverride): GridState {
    return { ...state, columns: { ...state.columns,
        ...Object.fromEntries(ids.map(id => [id, { ...own(state.columns, id), ...patch }])) } };
}

export function toggleGroup(state: GridState, label: string) {
    const collapsed = new Set(state.collapsedGroups);
    if (!collapsed.delete(label)) collapsed.add(label);
    return { ...state, collapsedGroups: [...collapsed] };
}

export interface Facet { key: string; label: string; count: number }
export function getFacets<T>(id: string, rows: readonly T[], columns: readonly DataColumn<T>[], state: GridState,
    children: (row: T) => readonly T[] | undefined): Facet[] {
    const getValue = columns.find(c => c.id === id)?.getValue;
    if (!getValue) return [];
    const filters = { ...state.filters };
    delete filters[id];
    const view = buildGridView(rows, columns, { ...state, filters, sort: [] }, children, false);
    const counts = new Map<string, Facet>();
    for (const row of allFilteredRows(view.rows, view.getChildren, view.isMatch)) {
        const value = getValue(row), key = valueKey(value);
        const previous = counts.get(key);
        if (previous) previous.count++;
        else counts.set(key, { key, label: valueText(value) || '(Пусто)', count: 1 });
    }
    const compare = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
    return [...counts.values()].sort((a,b) => compare.compare(a.label, b.label));
}

export function scopedRows<T>(roots: readonly T[], view: ReturnType<typeof buildGridView<T>>,
    sourceChildren: (row: T) => readonly T[] | undefined, scope: TotalScope) {
    return totalRows(roots, view.getChildren, r => view.isMatch(r) &&
        (scope !== 'leaves' || !sourceChildren(r)?.length), scope);
}

export function createFormatter(options?: ColumnOverride) {
    if (!options?.format) return undefined;
    const { format, decimals = 2 } = options;
    const number = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    const date = format === 'date' ? new Intl.DateTimeFormat('ru-RU') : undefined;
    return (value: GridValue): string => {
        if (value == null || value === '') return '—';
        if (date) {
            const parsed = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : undefined;
            return parsed && Number.isFinite(parsed.getTime()) ? date.format(parsed) : valueText(value);
        }
        if (typeof value !== 'number' || !Number.isFinite(value)) return valueText(value);
        return number.format(value) + (format === 'rubles' ? ' ₽' : format === 'percent' ? ' %' : '');
    };
}

/** Sampling spans the full logical result, including rows outside the DOM. */
export function measureColumns<T>(rows: Iterable<T>, columns: readonly DataColumn<T>[],
    header: (id: string) => string, measure: (text: string, heading: boolean) => number,
    overrides: GridState['columns'], sampleSize = 1000) {
    const targets = columns.filter(c => c.resizable !== false && (c.getValue || c.getAutoSizeText));
    const sizes = new Map<string, number>();
    if (!targets.length) return sizes;
    const items = Array.isArray(rows) ? rows as T[] : Array.from(rows);
    const count = Math.min(items.length, Math.max(1, Math.floor(sampleSize) || 1000));
    for (const column of targets) {
        const format = createFormatter(own(overrides, column.id));
        let width = measure(header(column.id), true) + 60;
        for (let i = 0; i < count && width < 1200; i++) {
            const row = items[count === 1 ? 0 : Math.round(i * (items.length - 1) / (count - 1))];
            const value = column.getAutoSizeText && !format ? column.getAutoSizeText(row) :
                (format ?? valueText)(column.getValue?.(row));
            for (const line of value.split(/\r?\n/)) width = Math.max(width, measure(line, false) + 26);
        }
        sizes.set(column.id, Math.max(48, Math.min(1200, Math.ceil(width))));
    }
    return sizes;
}
