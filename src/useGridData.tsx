import { useMemo, useCallback, useState } from 'react';
import { allFilteredRows, applyColumns, buildGridView, columnTotals, keyForRow, own, valueText } from './gridModel.js';
import type { ColumnOverride, GridState, GridValue, TotalScope } from './gridModel.js';
import type { DataGridProps, GridColumn } from './gridTypes.js';
import { partitionPinnedRows } from './model.js';
import type { RowId } from './model.js';
import { createFormatter, foldColumns, getFacets, scopedRows } from './engine/columns.js';
import { compilePaint } from './engine/format.js';
import { compileFormulas } from './engine/formulas.js';
import { expandedGroups, groupColumns, groupedLayout, toggleRowGroup } from './engine/groups.js';
import { gridQuery } from './engine/source.js';
import { GridIcon } from './GridIcon.js';

const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export function labelOf<T, P>(column: GridColumn<T, P>) {
    return column.label ?? (typeof column.header === 'string' || typeof column.header === 'number' ? String(column.header) : column.id);
}
const defaultLabel = (v: GridValue) => typeof v === 'number' ? decimal.format(v) : valueText(v);
type Props<T,P> = Pick<DataGridProps<T,P>, 'rows' | 'columns' | 'getRowId' | 'getChildren' | 'canExpand'> & {
    queryMode: 'client'|'manual'; state: GridState; sortChildren: boolean; totalScope: TotalScope;
    customSummary: boolean;
    expanded: ReadonlySet<RowId>; rowHeight: NonNullable<DataGridProps<T,P>['rowHeight']>;
};
export function useGridData<T,P>({ rows, columns: base, getRowId, getChildren, canExpand, queryMode, state, sortChildren, expanded, totalScope, rowHeight, customSummary }: Props<T,P>) {
    const formulas = useMemo(() => compileFormulas(base, state.formulas), [base, state.formulas]);
    const columns = useMemo<readonly GridColumn<T,P>[]>(() => formulas.computed.length ? [...base,
        ...formulas.computed.map((c): GridColumn<T,P> => ({
            ...c, width: 140, header: c.label, category:'Формулы', align:'right',
            renderCell: ({row}) => { const v = c.getValue(row); return v === null ? '—' : decimal.format(v); },
        }))] : base, [base, formulas]);
    const configured = useMemo(() => applyColumns(columns, state), [columns, state.columns, state.order]);
    const { items: effective, foldable } = useMemo(() => foldColumns(configured, state.collapsedGroups), [configured, state.collapsedGroups]);
    const visibleColumns = useMemo(() => effective.filter(c => !c.hidden), [effective]);
    const sourceChildren = useCallback((row: T) => canExpand?.(row) === false ? undefined : getChildren?.(row), [getChildren, canExpand]);
    const view = useMemo(() => {
        if (queryMode==='client') return buildGridView(rows, columns, state, sourceChildren, sortChildren);
        const query = gridQuery(state,base);
        return {rows, getChildren:sourceChildren, isMatch:(_row:T)=>true,
            activeFilters:Object.keys(query.filters).length + Number(!!query.search), activeSorts:query.sort.length};
    }, [rows, base, columns, queryMode, state.filters, state.sort, state.search, sourceChildren, sortChildren]);
    const facets = useCallback((id: string) => getFacets(id, rows, columns, state, sourceChildren),
        [rows, columns, state.filters, state.search, sourceChildren]);
    const filteredRows = useCallback(() => allFilteredRows(view.rows, view.getChildren, view.isMatch), [view]);
    const effectiveHeight = useCallback((row: T, depth: number) =>
        own(state.rowHeights, keyForRow(getRowId(row))) ??
        state.rowHeight ?? (typeof rowHeight === 'function' ? rowHeight(row, depth) : rowHeight),
    [state.rowHeights, state.rowHeight, getRowId, rowHeight]);
    const filteredCanExpand = useCallback((row: T) => Boolean(view.getChildren(row)?.length), [view.getChildren]);

    // Reuse statistical calculations while dragging a column boundary.
    const semantic = useMemo(() => JSON.stringify(Object.entries(state.columns).flatMap(
        ([id, {aggregate, weightColumnId, rules, format, decimals}]) =>
            aggregate !== undefined || rules?.length || format || weightColumnId
                ? [[id, {aggregate, weightColumnId, rules, format, decimals}]] : [])), [state.columns]);
    const options = useMemo<Record<string,ColumnOverride>>(() => Object.fromEntries(JSON.parse(semantic)), [semantic]);
    const styles = useMemo(() => new Map(columns.map(c => {
        const o = own(options, c.id);
        return [c.id, { format: createFormatter(o), paint: compilePaint(c, o?.rules ?? [], columns, filteredRows) }];
    })), [columns, options, filteredRows]);
    const displayTotal = useCallback((id: string, value: GridValue) => {
        const agg = own(options,id)?.aggregate ?? columns.find(c => c.id === id)?.aggregate;
        return value == null ? '' : agg === 'count' || agg === 'distinct' ? defaultLabel(value) :
            (styles.get(id)?.format ?? defaultLabel)(value);
    }, [options, styles, columns]);
    const totals = useMemo(() => state.showTotals && !customSummary
        ? columnTotals(scopedRows(view.rows,view,sourceChildren,totalScope),columns,options)
        : new Map<string, GridValue>(), [state.showTotals, customSummary, view, columns, totalScope, sourceChildren, options]);
    const levels = useMemo(() => groupColumns<T,GridColumn<T,P>>(columns, state.groupBy), [columns, state.groupBy]);
    const [expansion, setExpansion] = useState(expandedGroups);
    const expandAllGroups = useCallback((expand = true) => setExpansion({ collapsed: !expand, exceptions: new Set() }), []);
    const summaryKey = useMemo(() => JSON.stringify((state.groupSummaries ?? []).filter(id =>
        visibleColumns.some(c => c.id === id))), [state.groupSummaries, visibleColumns]);
    const summarize = useMemo(() => {
        const ids: string[] = JSON.parse(summaryKey);
        const selected = columns.filter(c => ids.includes(c.id));
        return (members: readonly T[]) => {
            if (!selected.length) return [];
            const values = columnTotals(scopedRows(members,view,sourceChildren,totalScope),selected,options,columns);
            return selected.flatMap(c => values.has(c.id) ? [labelOf(c) + ' · ' + displayTotal(c.id, values.get(c.id))] : []);
        };
    }, [columns,summaryKey,view,sourceChildren,totalScope,options,displayTotal]);
    const { layout, data: originalData } = useMemo(() => groupedLayout({
        rows: view.rows, getRowId, getChildren: view.getChildren, canExpand: filteredCanExpand,
        expandedIds: expanded, rowHeight: effectiveHeight,
    }, levels, expansion, summarize), [view, getRowId, filteredCanExpand, expanded, effectiveHeight, levels, expansion, summarize]);
    const data = useMemo(() => {
        if (!state.rowPins || !Object.keys(state.rowPins).length) return originalData;
        const pinned = partitionPinnedRows(layout, state.rowPins);
        return [...pinned.top, ...pinned.body.positions.filter((p): p is import('./model.js').RowPosition<T> => !('kind' in p)), ...pinned.bottom];
    }, [layout, originalData, state.rowPins]);
    const linearRows = useMemo(() => data.map(p => p.row), [data]);
    const rowSignature = useMemo(() => JSON.stringify(data.map(p => p.id)), [data]);
    const renderGroupRow = useCallback((group: import('./model.js').GroupPosition) => {
        const label = labelOf(levels[group.depth]) + ' · ' + group.label;
        return <button type="button" className="dg__row-group" aria-expanded={group.expanded}
            title={[label, ...group.summaries].join('   ')} style={{ paddingInlineStart: 10 + Math.min(group.depth*16,100) }}
            onClick={() => setExpansion(previous => toggleRowGroup(previous, group.id))}>
            <GridIcon name="chevron" /><strong>{label}</strong><small>{group.count}</small>
            {group.summaries.map((s,i) => <span key={i}>{s}</span>)}
        </button>;
    }, [levels]);
    return { columns, configured, effective, foldable, visibleColumns, view, effectiveHeight, filteredCanExpand,
        linearRows, layout, data, rowSignature, totals, styles, displayTotal, facets, filteredRows, levels,
        expandAllGroups, renderGroupRow, formulas, sourceChildren };
}
