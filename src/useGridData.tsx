import { useMemo, useCallback, useState } from 'react';
import { activeFilter, allFilteredRows, applyColumns, buildGridView, columnTotals, keyForRow, own, valueText } from './gridModel.js';
import type { ColumnOverride, GridState, GridValue, TotalScope } from './gridModel.js';
import type { DataGridProps, GridColumn, GridSummaryRow } from './gridTypes.js';
import { partitionPinnedRows } from './model.js';
import type { RowId, GroupPosition } from './model.js';
import { createFormatter, foldColumns, getFacets, scopedRows } from './engine/columns.js';
import { compilePaint } from './engine/format.js';
import { mergeFormulaDefinitions } from './engine/formulaSchema.js';
import { compileFormulas } from './engine/formulas.js';
import { expandedGroups, filterGroupedRoots, groupColumns, groupedLayout, toggleRowGroup, groupTotalEnabled, setGroupTotal } from './engine/groups.js';
import { gridQuery } from './engine/source.js';
import { GridIcon } from './GridIcon.js';

const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export function labelOf<T, P>(column: GridColumn<T, P>) {
    return column.label ?? (typeof column.header === 'string' || typeof column.header === 'number' ? String(column.header) : column.id);
}
const defaultLabel = (v: GridValue) => typeof v === 'number' ? decimal.format(v) : valueText(v);
type Props<T,P> = Pick<DataGridProps<T,P>, 'rows' | 'columns' | 'getRowId' | 'getChildren' | 'canExpand' | 'managedFormulas'> & {
    queryMode: 'client'|'manual'; state: GridState; sortChildren: boolean; totalScope: TotalScope;
    customSummary: boolean;
    getGroupSummaryRows: DataGridProps<T,P>['getGroupSummaryRows'];
    change: (update: (previous: GridState) => GridState) => void;
    expanded: ReadonlySet<RowId>; rowHeight: NonNullable<DataGridProps<T,P>['rowHeight']>;
};
export function useGridData<T,P>({ rows, columns: base, getRowId, getChildren, canExpand, queryMode, state, managedFormulas, sortChildren, expanded, totalScope, rowHeight, customSummary, getGroupSummaryRows, change }: Props<T,P>) {
    const definitions = useMemo(() => mergeFormulaDefinitions(state.formulas,managedFormulas),[state.formulas,managedFormulas]);
    const formulas = useMemo(() => compileFormulas(base, definitions, new Set(managedFormulas?.map(f=>f.id))), [base, definitions, managedFormulas]);
    const columns = useMemo<readonly GridColumn<T,P>[]>(() => formulas.computed.length ? [...base,
        ...formulas.computed.map((c): GridColumn<T,P> => ({
            ...c, width:c.width ?? 140, header:c.label, category:c.category ?? 'Формулы',
            align:c.valueType==='text'?'left':'right',
            aggregate:c.getTotal ?? c.aggregate ?? (c.valueType && c.valueType!=='number' ? false : 'sum'),
            renderCell: ({row}) => { const v = c.getValue(row); return v == null ? '—' : defaultLabel(v); },
        }))] : base, [base, formulas]);
    const configured = useMemo(() => applyColumns(columns, state), [columns, state.columns, state.order]);
    const { items: effective, foldable } = useMemo(() => foldColumns(configured, state.collapsedGroups), [configured, state.collapsedGroups]);
    const visibleColumns = useMemo(() => effective.filter(c => !c.hidden), [effective]);
    const sourceChildren = useCallback((row: T) => canExpand?.(row) === false ? undefined : getChildren?.(row), [getChildren, canExpand]);
    const baseView = useMemo(() => {
        if (queryMode==='client') return buildGridView(rows, columns, state, sourceChildren, sortChildren);
        const query = gridQuery(state,base,managedFormulas);
        return {rows, getChildren:sourceChildren, isMatch:(_row:T)=>true,
            activeFilters:Object.keys(query.filters).length + Number(!!query.search), activeSorts:query.sort.length};
    }, [rows, base, columns, queryMode, state.filters, state.sort, state.search, managedFormulas, sourceChildren, sortChildren]);
    // Reuse statistical calculations while dragging a column boundary.
    const semantic = useMemo(() => JSON.stringify(Object.entries(state.columns).flatMap(
        ([id, {aggregate, weightColumnId, rules, format, decimals}]) =>
            aggregate !== undefined || rules?.length || format || weightColumnId
                ? [[id, {aggregate, weightColumnId, rules, format, decimals}]] : [])), [state.columns]);
    const options = useMemo<Record<string,ColumnOverride>>(() => Object.fromEntries(JSON.parse(semantic)), [semantic]);
    const levels = useMemo(() => groupColumns<T,GridColumn<T,P>>(columns, state.groupBy), [columns, state.groupBy]);
    const formulaColumns = useMemo(()=>columns.filter(c=>formulas.computed.some(f=>f.id===c.id)),[columns,formulas]);
    const view = useMemo(()=>{
        const byId=new Map(columns.map(c=>[c.id,c]));
        const formulaIds=new Set(formulaColumns.map(c=>c.id));
        const valid=(state.groupFilters??[]).filter(f=>levels.some(c=>c.id===f.levelId) && byId.has(f.columnId) && activeFilter(f.filter));
        if(!valid.length)return baseView;
        const roots=filterGroupedRoots(baseView.rows,levels,valid,(members,group,ids)=>{
            if(!ids.length)return new Map<string,GridValue>();
            const getRows=()=>scopedRows(members,baseView,sourceChildren,totalScope);
            const selected=ids.flatMap(id=>byId.has(id)?[byId.get(id)!]:[]);
            if(!getGroupSummaryRows)return columnTotals(getRows(),selected,options,columns);
            const selectedFormulas=selected.filter(c=>formulaIds.has(c.id));
            const extra=selectedFormulas.length?columnTotals(getRows(),selectedFormulas,options,columns):new Map<string,GridValue>();
            const node=ids.some(id=>!formulaIds.has(id))?getGroupSummaryRows({roots:members,getRows,group})[0]:undefined;
            return new Map(ids.map(id=>[id,formulaIds.has(id)?extra.get(id):node?.getValue?.(id)]));
        });
        return {...baseView,rows:roots,activeFilters:baseView.activeFilters+valid.length};
    },[baseView,levels,state.groupFilters,columns,formulaColumns,sourceChildren,totalScope,options,getGroupSummaryRows]);
    const facets = useCallback((id: string) => getFacets(id, rows, columns, state, sourceChildren),
        [rows, columns, state.filters, state.search, sourceChildren]);
    const filteredRows = useCallback(() => allFilteredRows(view.rows, view.getChildren, view.isMatch), [view]);
    const effectiveHeight = useCallback((row: T, depth: number) =>
        own(state.rowHeights, keyForRow(getRowId(row))) ??
        state.rowHeight ?? (typeof rowHeight === 'function' ? rowHeight(row, depth) : rowHeight),
    [state.rowHeights, state.rowHeight, getRowId, rowHeight]);
    const filteredCanExpand = useCallback((row: T) => Boolean(view.getChildren(row)?.length), [view.getChildren]);

    const formulaDefaults = useMemo(()=>new Map(formulas.computed.map(f=>[f.id,f])),[formulas]);
    const styles = useMemo(() => new Map(columns.map(c => {
        const definition = formulaDefaults.get(c.id);
        const o = { ...(definition?.format ? {format:definition.format} : {}), ...(definition?.decimals!==undefined ? {decimals:definition.decimals} : {}), ...own(options, c.id) };
        return [c.id, { format: createFormatter(o), paint: compilePaint(c, o?.rules ?? [], columns, filteredRows) }];
    })), [columns, options, filteredRows, formulaDefaults]);
    const displayTotal = useCallback((id: string, value: GridValue) => {
        const agg = own(options,id)?.aggregate ?? columns.find(c => c.id === id)?.aggregate;
        return value == null ? '' : agg === 'count' || agg === 'distinct' ? defaultLabel(value) :
            (styles.get(id)?.format ?? defaultLabel)(value);
    }, [options, styles, columns]);
    const totals = useMemo(() => state.showTotals && (!customSummary || formulaColumns.length)
        ? columnTotals(scopedRows(view.rows,view,sourceChildren,totalScope),customSummary?formulaColumns:columns,options,columns)
        : new Map<string, GridValue>(), [state.showTotals, customSummary, view, columns, formulaColumns, totalScope, sourceChildren, options]);
    const decorateSummary = useCallback((nodes:readonly GridSummaryRow[], values:ReadonlyMap<string,GridValue>)=>{
        if(!nodes.length || !formulaColumns.length)return nodes;
        const first=nodes[0], ids=new Set(formulaColumns.map(c=>c.id));
        return [{...first,
            getValue:(id:string)=>ids.has(id)?values.get(id):first.getValue?.(id),
            renderCell:(id:string)=>ids.has(id)?displayTotal(id,values.get(id)):first.renderCell(id),
        },...nodes.slice(1)];
    },[formulaColumns,displayTotal]);

    const [expansion, setExpansion] = useState(expandedGroups);
    const expandAllGroups = useCallback((expand = true) => setExpansion({ collapsed: !expand, exceptions: new Set() }), []);
    const summaryKey = useMemo(() => JSON.stringify((state.groupSummaries ?? []).filter(id =>
        visibleColumns.some(c => c.id === id))), [state.groupSummaries, visibleColumns]);
    const summarize = useMemo(() => {
        const ids: string[] = JSON.parse(summaryKey);
        const selected = getGroupSummaryRows ? [] : columns.filter(c => ids.includes(c.id));
        return (members: readonly T[]) => {
            if (!selected.length) return [];
            const values = columnTotals(scopedRows(members,view,sourceChildren,totalScope),selected,options,columns);
            return selected.flatMap(c => values.has(c.id) ? [labelOf(c) + ' · ' + displayTotal(c.id, values.get(c.id))] : []);
        };
    }, [columns,summaryKey,view,sourceChildren,totalScope,options,displayTotal,getGroupSummaryRows]);
    const [expandedGroupSummaries, setExpandedGroupSummaries] = useState<ReadonlySet<string>>(() => new Set());
    const toggleGroupSummary = useCallback((id: string) => setExpandedGroupSummaries(previous => {
        const next = new Set(previous);
        if (!next.delete(id)) next.add(id);
        return next;
    }), []);
    const { layout, data: originalData, groupSummaryCells } = useMemo(() => {
        const groupSummaryCells = new Map<string, GridSummaryRow>();
        const byColumnId = new Map(columns.map(c => [c.id, c]));
        const sortRules = state.sort.filter(rule => {
            const c = byColumnId.get(rule.columnId);
            return c?.getValue && c.sortable !== false;
        });
        const sortColumns = sortRules.map(rule => byColumnId.get(rule.columnId)!);
        // A custom subtotal is the authoritative value, including when hidden.
        // Reuse it for rendering; generic totals only calculate sort columns if hidden.
        const groupNodes = new Map<string, readonly GridSummaryRow[]>();
        const getNodes = (members: readonly T[], group: GroupPosition) => {
            const cached = groupNodes.get(group.id);
            if (cached) return cached;
            const getRows = () => scopedRows(members,view,sourceChildren,totalScope);
            const nodes = getGroupSummaryRows
                ? decorateSummary(getGroupSummaryRows({ roots: members, getRows, group }),
                    formulaColumns.length?columnTotals(getRows(),formulaColumns,options,columns):new Map())
                : (() => {
                    const values = columnTotals(getRows(),
                        groupTotalEnabled(state, group.id) ? columns : sortColumns,
                        options, columns);
                    return [{
                        id: 'total', label: 'Итог группы', getValue: (id: string) => values.get(id),
                        renderCell: (id: string) => {
                            const formatted = displayTotal(id, values.get(id));
                            return id === visibleColumns[0]?.id
                                ? 'Итог' + (formatted ? ' · ' + formatted : '') : formatted;
                        },
                    }] satisfies GridSummaryRow[];
                })();
            groupNodes.set(group.id, nodes);
            return nodes;
        };
        const subtotal = (members: readonly T[], group: GroupPosition) => {
            if (!groupTotalEnabled(state, group.id)) return [];
            const nodes = getNodes(members, group);
            const result: GridSummaryRow[] = [], seen = new Set<string>();
            function visit(items: readonly GridSummaryRow[]) {
                for (const node of items) {
                    if (seen.has(node.id)) throw new Error('DataGrid: duplicate group summary id: ' + node.id);
                    seen.add(node.id);
                    groupSummaryCells.set(JSON.stringify([group.id,node.id]), node);
                    result.push(node);
                    if (node.children && expandedGroupSummaries.has(JSON.stringify([group.id,node.id]))) visit(node.children);
                }
            }
            visit(nodes);
            return result;
        };
        return { ...groupedLayout({
            rows: view.rows, getRowId, getChildren: view.getChildren, canExpand: filteredCanExpand,
            expandedIds: expanded, rowHeight: effectiveHeight,
        }, levels, expansion, summarize, subtotal, sortRules.length ? {
            rules: sortRules,
            getValue: (members, group, id) => getNodes(members, group)[0]?.getValue?.(id),
        } : undefined), groupSummaryCells };
    }, [view, getRowId, filteredCanExpand, expanded, effectiveHeight, levels, expansion, summarize,
        state.sort, state.showGroupTotals, state.groupTotalOverrides, expandedGroupSummaries, getGroupSummaryRows, sourceChildren, totalScope, columns, options, displayTotal, visibleColumns, formulaColumns, decorateSummary]);
    const previewFormula = useCallback((local:readonly import('./gridModel.js').FormulaDefinition[],id:string)=>{
        const compiled=compileFormulas(base,mergeFormulaDefinitions(local,managedFormulas),new Set(managedFormulas?.map(f=>f.id)));
        const error=compiled.errors.get(id), formula=compiled.computed.find(c=>c.id===id);
        if(error||!formula)return {samples:[],count:0,error:error??'Колонка недоступна'};
        const observations=scopedRows(view.rows,view,sourceChildren,totalScope);
        const samples=observations.slice(0,3).map(row=>{const v=formula.getValue(row);return v==null?'—':defaultLabel(v);});
        const mode=own(options,id)?.aggregate??formula.getTotal??formula.aggregate??(formula.valueType&&formula.valueType!=='number'?false:'sum');
        const previewColumn={...formula,width:formula.width??140,aggregate:mode};
        const previewColumns=[...base,...compiled.computed.map(c=>({...c,width:c.width??140})),previewColumn];
        const value=columnTotals(observations,[previewColumn],options,previewColumns).get(id);
        return {samples,count:observations.length,total:value==null?'—':defaultLabel(value)};
    },[base,managedFormulas,view,sourceChildren,totalScope,options]);
    const data = useMemo(() => {
        if (!state.rowPins || !Object.keys(state.rowPins).length) return originalData;
        const pinned = partitionPinnedRows(layout, state.rowPins);
        return [...pinned.top, ...pinned.body.positions.filter((p): p is import('./model.js').RowPosition<T> => !('kind' in p)), ...pinned.bottom];
    }, [layout, originalData, state.rowPins]);
    const linearRows = useMemo(() => data.map(p => p.row), [data]);
    const rowSignature = useMemo(() => JSON.stringify(data.map(p => p.id)), [data]);
    const renderGroupRow = useCallback((group: import('./model.js').GroupPosition) => {
        const label = labelOf(levels[group.depth]) + ' · ' + group.label;
        const enabled = groupTotalEnabled(state, group.id);
        return <div className="dg__group-actions">
            <button type="button" className="dg__row-group" aria-expanded={group.expanded}
                title={[label, ...group.summaries].join('   ')} style={{ paddingInlineStart: 10 + Math.min(group.depth*16,100) }}
                onClick={() => setExpansion(previous => toggleRowGroup(previous, group.id))}>
                <GridIcon name="chevron" /><strong>{label}</strong><small>{group.count}</small>
                {group.summaries.map((s,i) => <span key={i}>{s}</span>)}
            </button>
            <button type="button" className="dg__group-total-button" aria-pressed={enabled}
                aria-label={(enabled ? 'Скрыть итог группы ' : 'Показать итог группы ') + label}
                title={(enabled ? 'Скрыть' : 'Показать') + ' итог группы'}
                onClick={() => change(previous => setGroupTotal(previous, group.id, !groupTotalEnabled(previous,group.id)))}>
                <GridIcon name="sigma" /> <span>Итог</span>
            </button>
        </div>;
    }, [levels, state.showGroupTotals, state.groupTotalOverrides, change]);
    return { columns, configured, effective, foldable, visibleColumns, view, effectiveHeight, filteredCanExpand,
        linearRows, layout, data, rowSignature, totals, styles, displayTotal, facets, filteredRows, levels,
        expandAllGroups, renderGroupRow, groupSummaryCells, expandedGroupSummaries, toggleGroupSummary, formulas, sourceChildren, decorateSummary, previewFormula };
}
