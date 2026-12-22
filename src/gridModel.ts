import type { LayoutColumn, PinSide, RowId, RowPinSide } from './model.js';

export type GridValue = string | number | boolean | Date | null | undefined;
export type FilterOperator = 'contains' | 'startsWith' | 'equals' | 'notEquals' |
    'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'in' | 'empty' | 'notEmpty';

export interface FilterClause {
    operator: FilterOperator;
    value: string;
    second?: string;
}
export interface ColumnFilter {
    mode: 'and' | 'or';
    clauses: FilterClause[];
    /** Exact typed facet values. An empty array intentionally selects no values. */
    selectedKeys?: string[];
}
export interface SortRule {
    columnId: string;
    direction: 'asc' | 'desc';
}
export const AGGREGATES = ['sum', 'avg', 'min', 'max', 'count', 'distinct', 'median', 'weightedAvg'] as const;
export type Aggregate = typeof AGGREGATES[number];
export type ValueFormat = 'number' | 'rubles' | 'percent' | 'date';
export interface FormatRule {
    kind: 'condition' | 'scale' | 'zero' | 'bar' | 'top' | 'bottom';
    target: 'text' | 'background';
    color: string;
    lowColor: string;
    operator: 'gt' | 'gte' | 'lt' | 'lte' | 'equals' | 'notEquals' | 'between' | 'contains' | 'empty' | 'notEmpty';
    value: string;
    second?: string;
    compareTo?: string;
}
export interface ColumnOverride {
    width?: number;
    pin?: PinSide | null;
    hidden?: boolean;
    group?: string;
    background?: string;
    color?: string;
    aggregate?: Aggregate | false;
    weightColumnId?: string;
    rules?: FormatRule[];
    format?: ValueFormat;
    decimals?: number;
}
export interface PivotConfig {
    row: string;
    column: string;
    value: string;
    aggregate: Aggregate;
    weight: string;
}
export type FormulaValueType = 'number' | 'text' | 'boolean' | 'auto';
export interface FormulaDefinition {
    id: string;
    label: string;
    expression: string;
    /** Group/overall formula; aggregate functions reduce original observations. */
    totalExpression?: string;
    valueType?: FormulaValueType;
    category?: string;
    width?: number;
    format?: ValueFormat;
    decimals?: number;
    aggregate?: Aggregate | false;
    weightColumnId?: string;
    sortable?: boolean;
    filterable?: boolean;
}
/** Validate untrusted JSON without accepting functions or arbitrary properties. */
export function readFormulaDefinition(raw: unknown): FormulaDefinition {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Неверная конфигурация формулы.');
    const f = raw as Record<string, unknown>;
    if (typeof f.id !== 'string' || !/^[a-zA-Z0-9_:.-]{1,128}$/.test(f.id) ||
        ['__proto__','constructor','prototype'].includes(f.id) || typeof f.label !== 'string' || !f.label.trim() || f.label.length > 200 ||
        typeof f.expression !== 'string' || !f.expression.trim() || f.expression.length > 1000)
        throw new Error('Неверные ID, название или выражение формулы.');
    if (f.totalExpression !== undefined && (typeof f.totalExpression !== 'string' || f.totalExpression.length > 1000))
        throw new Error('Неверное выражение итога.');
    return { id:f.id, label:f.label.trim(), expression:f.expression,
        ...(typeof f.totalExpression === 'string' && f.totalExpression.trim() ? {totalExpression:f.totalExpression} : {}),
        ...(['number','text','boolean','auto'].includes(String(f.valueType)) && typeof f.valueType === 'string' ? {valueType:f.valueType as FormulaValueType} : {}),
        ...(typeof f.category === 'string' && f.category.trim() ? {category:f.category.trim().slice(0,200)} : {}),
        ...(typeof f.width === 'number' && Number.isFinite(f.width) ? {width:Math.max(48,Math.min(1200,Math.round(f.width)))} : {}),
        ...(['number','rubles','percent','date'].includes(String(f.format)) && typeof f.format === 'string' ? {format:f.format as ValueFormat} : {}),
        ...(typeof f.decimals === 'number' && Number.isFinite(f.decimals) ? {decimals:Math.max(0,Math.min(8,Math.round(f.decimals)))} : {}),
        ...(f.aggregate === false || AGGREGATES.includes(f.aggregate as Aggregate) ? {aggregate:f.aggregate as Aggregate|false} : {}),
        ...(typeof f.weightColumnId === 'string' && f.weightColumnId.length <= 128 ? {weightColumnId:f.weightColumnId} : {}),
        ...(typeof f.sortable === 'boolean' ? {sortable:f.sortable} : {}),
        ...(typeof f.filterable === 'boolean' ? {filterable:f.filterable} : {}),
    };
}
export interface GroupFilter {
    levelId: string;
    columnId: string;
    filter: ColumnFilter;
}
export interface GridState {
    groupFilters?: GroupFilter[];
    pivot?: PivotConfig;
    order: string[];
    groupBy?: string[];
    groupSummaries?: string[];
    /** Default visibility of per-group subtotal rows; overrides are keyed by group path. */
    showGroupTotals?: boolean;
    groupTotalOverrides?: Record<string, boolean>;
    collapsedGroups?: string[];
    search?: string;
    formulas?: FormulaDefinition[];
    columns: Record<string, ColumnOverride>;
    filters: Record<string, ColumnFilter>;
    sort: SortRule[];
    rowHeight: number | null;
    rowHeights: Record<string, number>;
    showFilters: boolean;
    showGroups: boolean;
    /** Optional for source compatibility with v3 controlled states. */
    showRowNumbers?: boolean;
    showTotals?: boolean;
    /** Keys use keyForRow(id); rows are pinned only while present in the visible view. */
    rowPins?: Record<string, RowPinSide>;
    scrollbars: 'auto' | 'always' | 'hidden';
}
export interface GridLayoutColumn extends LayoutColumn {
    group?: string;
    /** Settings-only category; independent from merged header groups. */
    category?: string;
    hideable?: boolean;
    resizable?: boolean;
}
export interface AggregateContext<T> {
    columnId: string;
    getValue: (row: T, columnId?: string) => GridValue;
}
export interface DataColumn<T> extends GridLayoutColumn {
    getValue?: (row: T) => GridValue;
    getExportValue?: (row: T) => GridValue;
    getClipboardValue?: (row: T) => GridValue;
    /** Default: sum finite numeric getValue values. Set false for identifiers/percentages. */
    aggregate?: false | Aggregate | ((rows: readonly T[], context: AggregateContext<T>) => GridValue);
    /** Compiled formula reducer; explicit per-column overrides still take priority. */
    getTotal?: (rows:readonly T[])=>GridValue;
    weightColumnId?: string;
    groupable?: boolean;
    searchable?: boolean;
    /** Plain-text measurement for custom (including multi-line) renderers. */
    getAutoSizeText?: (row: T) => string;
    sortable?: boolean;
    filterable?: boolean;
}

export const OPERATORS: readonly FilterOperator[] = [
    'contains', 'startsWith', 'equals', 'notEquals', 'gt', 'gte', 'lt',
    'lte', 'between', 'in', 'empty', 'notEmpty',
];
export const emptyFilter = (): ColumnFilter => ({ mode: 'and', clauses: [] });
export const defaultGridState = (): GridState => ({
    order: [], columns: {}, filters: {}, sort: [], groupBy: [], groupFilters: [], groupSummaries: [], collapsedGroups: [], search: '', formulas: [],
    rowHeight: null, rowHeights: {}, showFilters: true, showGroups: true,
    scrollbars: 'auto', showRowNumbers: false, showTotals: false, rowPins: {}, showGroupTotals: false, groupTotalOverrides: {},
});

const object = (value: unknown): Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value as Record<string, unknown> : {};
const stringList = (value: unknown): string[] =>
    Array.isArray(value) ? [...new Set(value.filter((x): x is string => typeof x === 'string'))] : [];
const bounded = (value: unknown, min: number, max: number): number | undefined =>
    typeof value === 'number' && Number.isFinite(value)
        ? Math.min(max, Math.max(min, Math.round(value))) : undefined;
const color = (value: unknown): string | undefined =>
    typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;

export function readGridState(value: unknown): GridState {
    const input = object(value);
    const defaults = defaultGridState();
    const pivot = object(input.pivot);
    const columns = Object.fromEntries(Object.entries(object(input.columns)).map(([id, raw]) => {
        const c = object(raw);
        const result: ColumnOverride = {};
        const width = bounded(c.width, 48, 1200);
        if (width !== undefined) result.width = width;
        if (c.pin === 'left' || c.pin === 'right' || c.pin === null) result.pin = c.pin;
        if (typeof c.hidden === 'boolean') result.hidden = c.hidden;
        if (typeof c.group === 'string') result.group = c.group.slice(0, 100);
        const bg = color(c.background), text = color(c.color);
        if (c.aggregate === false || AGGREGATES.includes(c.aggregate as Aggregate)) result.aggregate = c.aggregate as Aggregate | false;
        if (typeof c.weightColumnId === 'string') result.weightColumnId = c.weightColumnId;
        if (['number','rubles','percent','date'].includes(String(c.format)) && typeof c.format === 'string') result.format = c.format as ValueFormat;
        const decimals = bounded(c.decimals, 0, 8);
        if (decimals !== undefined) result.decimals = decimals;
        if (Array.isArray(c.rules)) result.rules = c.rules.flatMap((raw): FormatRule[] => {
            const r = object(raw);
            if (typeof r.kind !== 'string' || !['condition','scale','zero','bar','top','bottom'].includes(r.kind)
                || typeof r.operator !== 'string' || !['gt','gte','lt','lte','equals','notEquals','between','contains','empty','notEmpty'].includes(r.operator)
                || !color(r.color) || !color(r.lowColor)) return [];
            return [{
                kind: r.kind as FormatRule['kind'], target: r.target === 'text' ? 'text' : 'background',
                color: color(r.color)!, lowColor: color(r.lowColor)!, operator: r.operator as FormatRule['operator'],
                value: typeof r.value === 'string' ? r.value : '',
                ...(typeof r.second === 'string' ? { second: r.second } : {}),
                ...(typeof r.compareTo === 'string' ? { compareTo: r.compareTo } : {}),
            }];
        });
        if (bg) result.background = bg;
        if (text) result.color = text;
        return [id, result];
    }));
    const readFilter = (raw: unknown): ColumnFilter => {
        const f = object(raw);
        const clauses: FilterClause[] = Array.isArray(f.clauses) ? f.clauses.flatMap(rawClause => {
            const c = object(rawClause);
            if (!OPERATORS.includes(c.operator as FilterOperator)) return [];
            return [{
                operator: c.operator as FilterOperator,
                value: typeof c.value === 'string' ? c.value : '',
                ...(typeof c.second === 'string' ? { second: c.second } : {}),
            }];
        }) : [];
        const group: ColumnFilter = { mode: f.mode === 'or' ? 'or' : 'and', clauses };
        if (Array.isArray(f.selectedKeys)) group.selectedKeys = stringList(f.selectedKeys);
        return group;
    };
    const filters = Object.fromEntries(Object.entries(object(input.filters)).map(([id,raw]) => [id,readFilter(raw)]));
    const groupFilters: GroupFilter[] = Array.isArray(input.groupFilters) ? input.groupFilters.flatMap(raw => {
        const f = object(raw);
        return typeof f.levelId === 'string' && typeof f.columnId === 'string'
            ? [{levelId:f.levelId,columnId:f.columnId,filter:readFilter(f.filter)}] : [];
    }) : [];
    const seen = new Set<string>();
    const sort: SortRule[] = Array.isArray(input.sort) ? input.sort.flatMap(raw => {
        const s = object(raw);
        if (typeof s.columnId !== 'string' || seen.has(s.columnId) || (s.direction !== 'asc' && s.direction !== 'desc')) return [];
        seen.add(s.columnId);
        return [{ columnId: s.columnId, direction: s.direction }];
    }) : [];
    const rowHeights = Object.fromEntries(Object.entries(object(input.rowHeights)).flatMap(([id, raw]) => {
        const h = bounded(raw, 24, 240);
        return h === undefined ? [] : [[id, h]];
    }));
    return {
        order: stringList(input.order), columns, filters, sort,
        ...(typeof pivot.row === 'string' && typeof pivot.column === 'string' && typeof pivot.value === 'string'
            ? { pivot:{ row:pivot.row, column:pivot.column, value:pivot.value, weight:typeof pivot.weight === 'string' ? pivot.weight : '',
                aggregate:AGGREGATES.includes(pivot.aggregate as Aggregate) ? pivot.aggregate as Aggregate : 'sum' as const } } : {}),
        groupBy: stringList(input.groupBy), groupFilters, groupSummaries: stringList(input.groupSummaries),
        showGroupTotals: input.showGroupTotals === true,
        groupTotalOverrides: Object.fromEntries(Object.entries(object(input.groupTotalOverrides))
            .filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean')),
        collapsedGroups: stringList(input.collapsedGroups), search: typeof input.search === 'string' ? input.search : '',
        formulas: Array.isArray(input.formulas) ? input.formulas.flatMap(raw => {
            try {
                const f = readFormulaDefinition(raw);
                return f.id.startsWith('calc:') ? [f] : [];
            } catch { return []; }
        }) : [],
        rowHeight: bounded(input.rowHeight, 24, 240) ?? null,
        rowHeights,
        showFilters: typeof input.showFilters === 'boolean' ? input.showFilters : defaults.showFilters,
        showGroups: typeof input.showGroups === 'boolean' ? input.showGroups : defaults.showGroups,
        showRowNumbers: input.showRowNumbers === true,
        showTotals: input.showTotals === true,
        rowPins: Object.fromEntries(Object.entries(object(input.rowPins)).filter(
            (entry): entry is [string,RowPinSide] => /^(string|number):/.test(entry[0]) && (entry[1] === 'top' || entry[1] === 'bottom'),
        )),
        scrollbars: input.scrollbars === 'always' || input.scrollbars === 'hidden' ? input.scrollbars : 'auto',
    };
}

export const keyForRow = (id: RowId) => typeof id + ':' + String(id);
export function own<T>(record: Record<string, T>, key: string): T | undefined {
    return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

export function applyColumns<C extends GridLayoutColumn>(columns: readonly C[], state: GridState): C[] {
    const order = new Map(state.order.map((id, index) => [id, index]));
    const current = columns.map((column, index) => {
        const override = own(state.columns, column.id);
        const changed = { ...column };
        if (override) {
            if (override.width !== undefined && column.resizable !== false) { changed.width = override.width; changed.grow = 0; }
            if (override.pin !== undefined) {
                if (override.pin === null) delete changed.pin;
                else changed.pin = override.pin;
            }
            if (override.hidden !== undefined && column.hideable !== false) changed.hidden = override.hidden;
            if (override.group !== undefined) changed.group = override.group;
        }
        return { changed, index };
    });
    current.sort((a, b) => (order.get(a.changed.id) ?? state.order.length + a.index) - (order.get(b.changed.id) ?? state.order.length + b.index));
    const list = current.map(x => x.changed);
    return [...list.filter(c => c.pin === 'left'), ...list.filter(c => !c.pin), ...list.filter(c => c.pin === 'right')];
}

export function moveColumn<C extends GridLayoutColumn>(
    columns: readonly C[], state: GridState, source: string, target: string, after = false,
): GridState {
    if (source === target) return state;
    const list = applyColumns(columns, state);
    const moving = list.find(c => c.id === source), destination = list.find(c => c.id === target);
    if (!moving || !destination) return state;
    const order = list.map(c => c.id).filter(id => id !== source);
    order.splice(order.indexOf(target) + Number(after), 0, source);
    return {
        ...state, order,
        columns: { ...state.columns, [source]: { ...own(state.columns, source), pin: destination.pin ?? null } },
    };
}

export const valueText = (value: GridValue): string => {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
    return String(value);
};
const lower = (value: GridValue) => valueText(value).toLocaleLowerCase().trim();
const numeric = (value: GridValue): number | null => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim()) {
        const n = Number(value.trim().replace(',', '.'));
        return Number.isFinite(n) ? n : null;
    }
    return null;
};
export function activeClause(c: FilterClause) {
    return c.operator === 'empty' || c.operator === 'notEmpty' ||
        Boolean(c.value.trim() && (c.operator !== 'between' || c.second?.trim()));
}
export function activeFilter(f: ColumnFilter | undefined) {
    return f?.selectedKeys !== undefined || Boolean(f?.clauses.some(activeClause));
}
export function matchClause(value: GridValue, c: FilterClause): boolean {
    const text = lower(value), expected = lower(c.value);
    switch (c.operator) {
        case 'empty': return text === '';
        case 'notEmpty': return text !== '';
        case 'contains': return text.includes(expected);
        case 'startsWith': return text.startsWith(expected);
        case 'equals': return text === expected;
        case 'notEquals': return text !== expected;
        case 'in': return c.value.split(/[\r\n;]+/).map(x => lower(x)).filter(Boolean).includes(text);
        default: {
            const x = numeric(value), y = numeric(c.value);
            if (x === null || y === null) return false;
            if (c.operator === 'gt') return x > y;
            if (c.operator === 'gte') return x >= y;
            if (c.operator === 'lt') return x < y;
            if (c.operator === 'lte') return x <= y;
            const z = numeric(c.second);
            return z !== null && x >= Math.min(y, z) && x <= Math.max(y, z);
        }
    }
}
export function valueKey(value: GridValue): string {
    if (value == null || value === '' || (value instanceof Date && !Number.isFinite(value.getTime()))) return 'empty:';
    return (value instanceof Date ? 'date' : typeof value) + ':' + valueText(value);
}

export function compileFilter(f: ColumnFilter) {
    const keys = f.selectedKeys === undefined ? null : new Set(f.selectedKeys);
    const tests = f.clauses.filter(activeClause).map(c => {
        if (c.operator !== 'in') return (value: GridValue) => matchClause(value, c);
        const accepted = new Set(c.value.split(/[\r\n;]+/).map(x => lower(x)).filter(Boolean));
        return (value: GridValue) => accepted.has(lower(value));
    });
    return (value: GridValue) => (!keys || keys.has(valueKey(value))) &&
        (!tests.length || (f.mode === 'or' ? tests.some(test => test(value)) : tests.every(test => test(value))));
}
export function matchesFilter(value: GridValue, f: ColumnFilter) {
    return compileFilter(f)(value);
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function compareGridValues(a: GridValue, b: GridValue, direction: SortRule['direction']) {
    const emptyA = a === null || a === undefined || a === '';
    const emptyB = b === null || b === undefined || b === '';
    if (emptyA || emptyB) return Number(emptyA) - Number(emptyB);
    const result = typeof a === 'number' && typeof b === 'number' ? a - b
        : a instanceof Date && b instanceof Date ? a.getTime() - b.getTime()
        : collator.compare(valueText(a), valueText(b));
    return direction === 'asc' ? result : -result;
}

export function buildGridView<T>(
    roots: readonly T[], columns: readonly DataColumn<T>[], state: GridState,
    getChildren: ((row: T) => readonly T[] | undefined) | undefined,
    sortChildren = true,
) {
    const byId = new Map(columns.map(c => [c.id, c]));
    const filters = Object.entries(state.filters).flatMap(([id, f]) => {
        const column = byId.get(id);
        return column?.getValue && column.filterable !== false && activeFilter(f) ? [{ column, test: compileFilter(f) }] : [];
    });
    const query = lower(state.search);
    const searchable = query ? columns.filter(c => c.getValue && c.searchable !== false) : [];
    const rules = state.sort.flatMap(rule => {
        const column = byId.get(rule.columnId);
        return column?.getValue && column.sortable !== false ? [{ column, direction: rule.direction }] : [];
    });
    // Expensive accessors (e.g. report sums) must run once per row/criterion,
    // not on every comparator call in O(n log n) sorting.
    const sortKeys = new Map<T, GridValue[]>();
    const keys = (row: T) => {
        if (sortKeys.has(row)) return sortKeys.get(row)!;
        const values = rules.map(({ column }) => column.getValue!(row));
        sortKeys.set(row, values);
        return values;
    };
    const sort = (items: readonly T[]) => rules.length ? [...items].sort((a, b) => {
        const av = keys(a), bv = keys(b);
        for (let i = 0; i < rules.length; i++) {
            const result = compareGridValues(av[i], bv[i], rules[i].direction);
            if (result) return result;
        }
        return 0;
    }) : items;
    // Keep an ancestor as context when a descendant matches. Each row
    // must independently satisfy filters to be included in filtered export.
    const tree = new Map<T, readonly T[]>();
    const matchesByRow = new Set<T>();
    const visit = (items: readonly T[], depth: number): readonly T[] => {
        const result: T[] = [];
        for (const row of items) {
            const matches = filters.every(({ column, test }) => test(column.getValue!(row))) &&
                (!query || searchable.some(column => lower(column.getValue!(row)).includes(query)));
            if (matches) matchesByRow.add(row);
            const nested = getChildren?.(row);
            const children = nested?.length ? visit(nested, depth + 1) : [];
            if (matches || children.length) {
                result.push(row);
                if (children.length) tree.set(row, children);
            }
        }
        return depth === 0 || sortChildren ? sort(result) : result;
    };
    if (filters.length || query) {
        return {
            rows: visit(roots, 0),
            getChildren: (row: T) => tree.get(row),
            isMatch: (row: T) => matchesByRow.has(row),
            activeFilters: filters.length + Number(Boolean(query)),
            activeSorts: rules.length,
        };
    }
    const sortedChildren = new Map<T, readonly T[]>();
    return {
        rows: sort(roots),
        getChildren: (row: T) => {
            const children = getChildren?.(row);
            if (!children || !sortChildren || !rules.length) return children;
            if (sortedChildren.has(row)) return sortedChildren.get(row);
            const sorted = sort(children);
            sortedChildren.set(row, sorted);
            return sorted;
        },
        isMatch: (_row: T) => true,
        activeFilters: 0,
        activeSorts: rules.length,
    };
}

export interface CellCoordinate { row: number; column: number }
export interface Selection { anchor: CellCoordinate; focus: CellCoordinate }
export function bounds(selection: Selection) {
    return {
        r0: Math.min(selection.anchor.row, selection.focus.row),
        r1: Math.max(selection.anchor.row, selection.focus.row),
        c0: Math.min(selection.anchor.column, selection.focus.column),
        c1: Math.max(selection.anchor.column, selection.focus.column),
    };
}
export function containsCell(selection: Selection | null, row: number, column: number) {
    if (!selection) return false;
    const b = bounds(selection);
    return row >= b.r0 && row <= b.r1 && column >= b.c0 && column <= b.c1;
}
export function selectionStats<T>(rows: readonly T[], columns: readonly DataColumn<T>[], selection: Selection | null) {
    let count = 0, nonEmpty = 0, numbers = 0, sum = 0, min = Infinity, max = -Infinity;
    if (selection) {
        const b = bounds(selection);
        for (let r = Math.max(0, b.r0); r <= Math.min(rows.length - 1, b.r1); r++) {
            for (let c = Math.max(0, b.c0); c <= Math.min(columns.length - 1, b.c1); c++) {
                count++;
                const value = columns[c].getValue?.(rows[r]);
                if (value !== null && value !== undefined && value !== '') nonEmpty++;
                if (typeof value === 'number' && Number.isFinite(value)) {
                    numbers++; sum += value; min = Math.min(min, value); max = Math.max(max, value);
                }
            }
        }
    }
    return { count, nonEmpty, numbers, sum, average: numbers ? sum / numbers : null, min: numbers ? min : null, max: numbers ? max : null };
}
function tsvValue(value: GridValue) {
    const text = valueText(value);
    // Keep literal string values (including leading formula characters) as text on paste.
    const safe = typeof value === 'string' && /^[=+\-@]/.test(text) ? "'" + text : text;
    return /[\t\r\n"]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}
export function selectionTsv<T>(rows: readonly T[], columns: readonly DataColumn<T>[], selection: Selection | null) {
    if (!selection) return '';
    const b = bounds(selection);
    const lines: string[] = [];
    for (let r = Math.max(0, b.r0); r <= Math.min(rows.length - 1, b.r1); r++) {
        const cells: string[] = [];
        for (let c = Math.max(0, b.c0); c <= Math.min(columns.length - 1, b.c1); c++) {
            const column = columns[c];
            cells.push(tsvValue(column.getClipboardValue ? column.getClipboardValue(rows[r]) : column.getValue?.(rows[r])));
        }
        lines.push(cells.join('\t'));
    }
    return lines.join('\r\n');
}
export function* allFilteredRows<T>(
    rows: readonly T[],
    getChildren: (row: T) => readonly T[] | undefined,
    isMatch: (row: T) => boolean = () => true,
): Generator<T> {
    for (const row of rows) {
        if (isMatch(row)) yield row;
        yield* allFilteredRows(getChildren(row) ?? [], getChildren, isMatch);
    }
}

/** Scope is independent of expansion and virtual rendering. Roots avoid double counting tree subtotals. */
export type TotalScope = 'roots' | 'leaves' | 'all';
export function totalRows<T>(
    roots: readonly T[], children: (row: T) => readonly T[] | undefined,
    isMatch: (row: T) => boolean, scope: TotalScope = 'roots',
): T[] {
    if (scope === 'roots') return roots.filter(isMatch);
    const result: T[] = [];
    function visit(items: readonly T[]) {
        for (const row of items) {
            const nested = children(row) ?? [];
            if (isMatch(row) && (scope === 'all' || !nested.length)) result.push(row);
            visit(nested);
        }
    }
    visit(roots);
    return result;
}
export function columnTotals<T>(
    rows: readonly T[], columns: readonly DataColumn<T>[],
    overrides: Record<string, ColumnOverride> = {}, allColumns = columns,
): Map<string, GridValue> {
    const result = new Map<string, GridValue>();
    for (const column of columns) {
        const override = own(overrides, column.id);
        const mode = override?.aggregate ?? column.getTotal ?? column.aggregate ?? 'sum';
        if (mode === false) continue;
        if (typeof mode === 'function') {
            const byId = new Map(allColumns.map(c => [c.id, c]));
            result.set(column.id, mode(rows, {
                columnId: column.id,
                getValue: (row, id = column.id) => byId.get(id)?.getValue?.(row),
            }));
            continue;
        }
        if (!column.getValue) continue;
        const weightId = override?.weightColumnId ?? column.weightColumnId;
        const weight = mode === 'weightedAvg' ? allColumns.find(c => c.id === weightId)?.getValue : undefined;
        const distinct = mode === 'distinct' ? new Set<string>() : null;
        const values = mode === 'median' ? [] as number[] : null;
        let sum = 0, count = 0, denominator = 0, min = Infinity, max = -Infinity;
        for (const row of rows) {
            const value = column.getValue(row);
            if (value == null || value === '' || (typeof value === 'number' && !Number.isFinite(value))) continue;
            if (mode === 'count') { count++; continue; }
            if (distinct) { distinct.add(valueKey(value)); continue; }
            if (typeof value !== 'number') continue;
            const w = mode === 'weightedAvg' ? weight?.(row) : 1;
            if (typeof w !== 'number' || !Number.isFinite(w)) continue;
            sum += value * w; count++; denominator += w;
            min = Math.min(min, value); max = Math.max(max, value);
            values?.push(value);
        }
        let total: number;
        if (distinct) total = distinct.size;
        else if (mode === 'count') total = count;
        else if (!count) continue;
        else if (mode === 'min') total = min;
        else if (mode === 'max') total = max;
        else if (mode === 'avg' || mode === 'weightedAvg') total = denominator ? sum / denominator : NaN;
        else if (values) {
            values.sort((a,b) => a - b);
            const mid = Math.floor(values.length / 2);
            total = count % 2 ? values[mid] : values[mid - 1] / 2 + values[mid] / 2;
        } else total = sum;
        if (Number.isFinite(total)) result.set(column.id, total);
    }
    return result;
}
export function rowSelection(row: number, rowCount: number, columnCount: number): Selection | null {
    return row >= 0 && row < rowCount && columnCount > 0
        ? { anchor: { row, column: 0 }, focus: { row, column: columnCount - 1 } } : null;
}
export function columnSelection(column: number, rowCount: number, columnCount: number): Selection | null {
    return column >= 0 && column < columnCount && rowCount > 0
        ? { anchor: { row: 0, column }, focus: { row: rowCount - 1, column } } : null;
}
export interface GridPreset { name: string; state: GridState }
export function parsePreset(value: unknown): GridPreset {
    const input = object(value);
    if (input.format !== 'virtual-table-preset' || input.version !== 1 ||
        typeof input.name !== 'string' || !input.name.trim() ||
        typeof input.state !== 'object' || !input.state || Array.isArray(input.state) ||
        !Array.isArray(object(input.state).order) || !Array.isArray(object(input.state).sort)) {
        throw new Error('Файл не является конфигурацией DataGrid версии 1.');
    }
    return { name: input.name.trim(), state: readGridState(input.state) };
}
export function presetFile(preset: GridPreset) {
    return { format: 'virtual-table-preset', version: 1, name: preset.name, state: readGridState(preset.state) };
}

/** Store only explicit pins; null removes the override. */
export function pinGridRow(state: GridState, key: string, side: RowPinSide | null): GridState {
    const rowPins = { ...state.rowPins };
    if (side === null) delete rowPins[key]; else rowPins[key] = side;
    return { ...state, rowPins };
}
