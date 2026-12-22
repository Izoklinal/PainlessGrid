import {
    useCallback, useDeferredValue, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from 'react';
import type { CSSProperties, HTMLAttributes, KeyboardEvent, MouseEvent, PointerEvent, TdHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { PivotPanel } from './PivotPanel.js';
import { SelectionChart } from './SelectionChart.js';
import { scopedRows } from './engine/columns.js';
import { VirtualTable } from './VirtualTable.js';
import { labelOf, useGridData } from './useGridData.js';
import { useGridEditing } from './useGridEditing.js';
import { useAutoSize } from './useAutoSize.js';
import { setAllGroupTotals } from './engine/groups.js';
import { foldColumns, toggleGroup } from './engine/columns.js';
import { buildColumnModel } from './model.js';
import type { RowId, RowPinSide } from './model.js';
import type { VirtualTableHandle, VirtualColumn } from './types.js';
import type { DataGridProps, GridColumn, GridContext, GridMenuItem, GridSummaryRow } from './gridTypes.js';
import {
    activeFilter, allFilteredRows, applyColumns, containsCell, pinGridRow,
    defaultGridState, emptyFilter, keyForRow, moveColumn, own, readGridState,
    selectionStats, selectionTsv, rowSelection, columnSelection, parsePreset, presetFile,
} from './gridModel.js';
import type { CellCoordinate, GridState, Selection, SortRule, GridPreset } from './gridModel.js';
import { GridSettings } from './GridSettings.js';
import { FilterPopover } from './FilterPopover.js';
import { captureColumn, ColumnDragPreview } from './ColumnDragPreview.js';
import type { ColumnSnapshot } from './ColumnDragPreview.js';
import { GridContextMenu } from './GridContextMenu.js';
import { GridIcon } from './GridIcon.js';
import { resizeEdge, dragStarted, columnAtPoint, columnPreviewOffsets } from './headerGestures.js';
import { downloadXlsx } from './xlsx.js';
import './DataGrid.css';

const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const defaultViewport = { top: 0, left: 0, width: 0, height: 0 };

function interactive(target: EventTarget | null) {
    return target instanceof Element && Boolean(target.closest('button,a,input,select,textarea,[contenteditable="true"],[data-vt-no-toggle],[role="separator"]'));
}
function headerResizeTarget(header: HTMLElement, x: number): HTMLElement | null {
    const rect = header.getBoundingClientRect();
    const previous = header.previousElementSibling;
    const previousHeader = previous instanceof HTMLElement && previous.dataset.dgHeaderId ? previous : null;
    const edge = resizeEdge(x, { left: rect.left, right: rect.right, resizable: header.dataset.dgResizable === 'true' },
        previousHeader ? { right: previousHeader.getBoundingClientRect().right, resizable: previousHeader.dataset.dgResizable === 'true' } : undefined);
    return edge === 'previous' ? previousHeader : edge === 'current' ? header : null;
}
function readInitialState(key: string | undefined, initial: Partial<GridState> | undefined) {
    try {
        const saved = key && localStorage.getItem(key);
        if (saved) return readGridState(JSON.parse(saved));
    } catch { /* storage unavailable */ }
    return readGridState({ ...defaultGridState(), ...initial });
}
async function clipboard(text: string) {
    if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(text); return; } catch { /* try fallback */ }
    }
    const previous = document.activeElement;
    const field = document.createElement('textarea');
    field.value = text;
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    try {
        if (!document.execCommand('copy')) throw new Error('Буфер обмена недоступен');
    } finally {
        field.remove();
        if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    }
}
function nextSort(sort: SortRule[], id: string, multi: boolean): SortRule[] {
    const index = sort.findIndex(r => r.columnId === id);
    const direction = index < 0 ? 'asc' : sort[index].direction === 'asc' ? 'desc' : null;
    const result = multi ? sort.filter(r => r.columnId !== id) : [];
    if (direction) result.splice(multi && index >= 0 ? index : result.length, 0, { columnId: id, direction });
    return result;
}

interface DialogState { revision: number; selectedId?: string; rowKey?: string; initialTab?: string }
interface MenuState { x: number; y: number; items: readonly GridMenuItem[]; columnId?: string; rowKey?: string; summary?: boolean }
function menuPosition(x: number, y: number) {
    return { x: Math.max(4, Math.min(window.innerWidth - 208, x)), y: Math.max(4, Math.min(window.innerHeight - 8, y)) };
}
interface DragState { summary?: boolean; pointerId: number; anchor: CellCoordinate; x: number; y: number }
interface HeaderDrag {
    pointerId: number; sourceId: string; label: string;
    startX: number; startY: number; active: boolean;
    targetId: string | null; after: boolean; snapshot?: ColumnSnapshot | null;
}
interface DragVisual { sourceId: string; targetId: string | null; after: boolean; label: string; x: number; y: number; viewportWidth: number; scrollLeft: number; snapshot?: ColumnSnapshot | null | undefined }
interface ResizeState { pointerId: number; columnId: string; x: number; width: number }

export function DataGrid<T, P = undefined>({
    rows, columns: baseColumns, getRowId, getChildren, canExpand, queryMode='client',
    rowHeight = 48, expandedIds, defaultExpandedIds, onExpandedChange,
    state: controlledState, defaultState, onStateChange, storageKey, gridRef,
    settingsTabs, settingsDefaultTab, showSettingsButton = false, settingsPortalTarget,
    gridClassName, showToolbar: _showToolbar, selectable = true, sortChildren = true,
    showExpanderColumn = Boolean(getChildren), totalScope = 'roots', getSummaryRows, getGroupSummaryRows,
    managedFormulas, exportFilename = 'table.xlsx', onExport, getContextMenuItems, onEdit,
    onSelectionChange, onViewportChange, containerProps, expandOnRowClick,
    expanderColumnId: _legacyExpanderColumnId, ...tableProps
}: DataGridProps<T, P>) {
    const virtualRef = useRef<VirtualTableHandle>(null);
    const [localState, setLocalState] = useState(() => readInitialState(storageKey, defaultState));
    const state = controlledState ?? localState;
    const stateRef = useRef(state);
    stateRef.current = state;
    const change = useCallback((update: (previous: GridState) => GridState) => {
        const next = update(stateRef.current);
        stateRef.current = next;
        if (controlledState === undefined) setLocalState(next);
        onStateChange?.(next);
    }, [controlledState !== undefined, onStateChange]); // controlled/uncontrolled mode is stable

    useEffect(() => {
        if (!storageKey) return;
        try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* storage unavailable */ }
    }, [state, storageKey]);
    const [presets, setPresets] = useState<GridPreset[]>(() => {
        try {
            const raw = storageKey && localStorage.getItem(storageKey + '.presets');
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed.flatMap(item => { try { return [parsePreset(item)]; } catch { return []; } }) : [];
        } catch { return []; }
    });
    useEffect(() => {
        if (!storageKey) return;
        try { localStorage.setItem(storageKey + '.presets', JSON.stringify(presets.map(presetFile))); } catch { /* unavailable */ }
    }, [presets, storageKey]);
    const reset = useCallback(() => change(() => readGridState({ ...defaultGridState(), ...defaultState })), [change, defaultState]);

    const [localExpanded, setLocalExpanded] = useState<ReadonlySet<RowId>>(() => new Set(defaultExpandedIds));
    const expanded = expandedIds ?? localExpanded;
    const expansionChange = useCallback((next: ReadonlySet<RowId>) => {
        if (expandedIds === undefined) setLocalExpanded(next);
        onExpandedChange?.(next);
    }, [expandedIds, onExpandedChange]);

    const { columns, configured, effective, foldable, visibleColumns, view, effectiveHeight, filteredCanExpand,
        linearRows, layout, rowSignature, totals, styles, displayTotal, facets, filteredRows, levels, expandAllGroups,
        renderGroupRow, groupSummaryCells, expandedGroupSummaries, toggleGroupSummary, formulas, sourceChildren, decorateSummary, previewFormula } = useGridData<T,P>({
        rows, columns: baseColumns, getRowId, state, managedFormulas, sortChildren, expanded, totalScope, rowHeight, queryMode, customSummary: Boolean(getSummaryRows), getGroupSummaryRows, change,
        ...(getChildren ? {getChildren} : {}), ...(canExpand ? {canExpand} : {}),
    });
    const pivotRows = useCallback(() => scopedRows(view.rows,view,sourceChildren,totalScope),[view,sourceChildren,totalScope]);
    const labeled = useMemo(() => columns.map(c => ({...c,label:labelOf(c)})),[columns]);
    const [chart, setChart] = useState<Selection | null>(null);
    const autoSizeColumns = useAutoSize(virtualRef, effective, filteredRows, state, change);
    const setGroupBy = useCallback((ids: readonly string[]) => change(s => ({
        ...s, groupBy: [...new Set(ids)].filter(id => columns.some(c => c.id === id && c.getValue && c.groupable !== false)),
    })), [columns, change]);
    const renderColumnGroup = useCallback((label: string) => {
        if (!foldable.has(label)) return label;
        const collapsed = state.collapsedGroups?.includes(label) ?? false;
        return <button type="button" className="dg__fold" aria-expanded={!collapsed}
            aria-label={(collapsed ? 'Развернуть ' : 'Свернуть ') + label}
            onClick={() => change(s => toggleGroup(s,label))}>
            <GridIcon name="chevron" /><span>{label}</span>
        </button>;
    }, [foldable, change, state.collapsedGroups]);
    const dataIndexes = useMemo(() => new Map(visibleColumns.map((c, i) => [c.id, i])), [visibleColumns]);
    const numberId = useMemo(() => { let id = '__dg_row_number'; while (columns.some(c => c.id === id)) id += '_'; return id; }, [columns]);
    const expanderId = useMemo(() => { let id = '__dg_expand'; while (columns.some(c => c.id === id) || id === numberId) id += '_'; return id; }, [columns, numberId]);
    const utilityColumns = useMemo<VirtualColumn<T, P>[]>(() => [
        // The expander is always the outermost utility column, even with row numbers.
        ...(showExpanderColumn ? [{ id: expanderId, width: 34, pin: 'left' as const, header: '', className: 'dg__utility dg__expand-column',
            renderCell: () => null }] : []),
        ...(state.showRowNumbers ? [{ id: numberId, width: 52, pin: 'left' as const, header: '№', className: 'dg__utility dg__row-number',
            renderCell: (context: import('./types.js').CellContext<T, P>) => context.index + 1 }] : []),
    ], [state.showRowNumbers, showExpanderColumn, numberId, expanderId]);

    const layoutColumns = useMemo(() => [...utilityColumns, ...effective], [utilityColumns, effective]);

    const [expandedSummaries, setExpandedSummaries] = useState<ReadonlySet<string>>(() => new Set());
    const summaryNodes = useMemo<readonly GridSummaryRow[]>(() => !state.showTotals ? [] : getSummaryRows
        ? decorateSummary(getSummaryRows({ roots: view.rows, getRows: pivotRows }),totals) : [{
            id: 'legacy', label: 'Итог', getValue: id => totals.get(id),
            renderCell: id => {
                const formatted = displayTotal(id, totals.get(id));
                return id === visibleColumns[0]?.id ? 'Итог' + (formatted ? ' · ' + formatted : '') : formatted;
            },
        }], [state.showTotals, getSummaryRows, view.rows, pivotRows, totals, displayTotal, visibleColumns, decorateSummary]);
    const overallRows = useMemo(() => {
        const result: {node: GridSummaryRow; depth: number}[] = [], seen = new Set<string>();
        function visit(nodes: readonly GridSummaryRow[], depth: number) {
            for (const node of nodes) {
                if (seen.has(node.id)) throw new Error('DataGrid: duplicate summary id: ' + node.id);
                seen.add(node.id);
                result.push({node,depth});
                if (expandedSummaries.has(node.id) && node.children) visit(node.children, depth+1);
            }
        }
        visit(summaryNodes,0);
        return result;
    }, [summaryNodes, expandedSummaries]);
    const renderSummary = (node: GridSummaryRow, id: string, depth: number, expanded: boolean, toggle: () => void, group = false) => {
        const expander = node.children?.length ? <button type="button" className="vt__expander dg__summary-expander"
            aria-label={(expanded ? 'Свернуть ' : 'Раскрыть ') + (group ? 'итог группы' : node.label)}
            aria-expanded={expanded} onClick={toggle}><span className={expanded ? 'vt__chevron vt__chevron--expanded' : 'vt__chevron'}><GridIcon name="chevron" /></span></button> : null;
        if (showExpanderColumn && id === expanderId) return expander;
        if (id === numberId) return null;
        const content = node.renderCell(id);
        if (id === visibleColumns[0]?.id) return <div className="dg__summary-label" style={{paddingInlineStart:depth * 10}}>
            {!showExpanderColumn && expander}{content ?? node.label}</div>;
        return content;
    };
    const customSummaryRows = overallRows.map(({node,depth}) => ({
        id: node.id, ...(node.height === undefined ? {} : {height:node.height}),
        renderCell: (column: VirtualColumn<T,P>) => renderSummary(node,column.id,depth,expandedSummaries.has(node.id),() => setExpandedSummaries(previous => {
            const next = new Set(previous);
            if (!next.delete(node.id)) next.add(node.id);
            return next;
        })),
    }));
    const renderGroupSummaryCell = (position: import('./model.js').GroupSummaryPosition, column: VirtualColumn<T,P>) => {
        const node = groupSummaryCells.get(position.id);
        return node && renderSummary(node,column.id,0,expandedGroupSummaries.has(position.id),() => toggleGroupSummary(position.id),true);
    };
    const summaryRows = useMemo(() => [
        ...overallRows.map(({node}) => ({key:'overall:'+node.id,node})),
        ...layout.positions.flatMap(position => {
            if (!('kind' in position) || position.kind !== 'group-summary') return [];
            const node = groupSummaryCells.get(position.id);
            return node ? [{key:'group:'+position.id,node}] : [];
        }),
    ], [overallRows, layout, groupSummaryCells]);
    const summarySignature = JSON.stringify(summaryRows.map(row=>row.key));
    const summaryIndexes = useMemo(() => new Map(summaryRows.map((row,i)=>[row.key,i])),[summaryRows]);
    const summaryColumns = useMemo(() => visibleColumns.map(c => ({
        id:c.id, width:c.width, label:labelOf(c),
        getValue:(row: typeof summaryRows[number]) => row.node.getValue?.(c.id),
    })), [visibleColumns]);
    const [summarySelection, setSummarySelection] = useState<Selection | null>(null);
    const summaryRef = useRef<Selection | null>(null);
    const [summaryChart, setSummaryChart] = useState<Selection | null>(null);
    const clearSummary = useCallback(() => {
        summaryRef.current = null; setSummarySelection(null);
    }, []);
    const [selection, setSelectionState] = useState<Selection | null>(null);
    const selectionRef = useRef<Selection | null>(null);
    const select = useCallback((next: Selection | null) => {
        if (next) clearSummary();
        const previous = selectionRef.current;
        if (previous && next && previous.anchor.row === next.anchor.row && previous.anchor.column === next.anchor.column &&
            previous.focus.row === next.focus.row && previous.focus.column === next.focus.column) return;
        if (!previous && !next) return;
        selectionRef.current = next;
        setSelectionState(next);
        onSelectionChange?.(next);
    }, [onSelectionChange, clearSummary]);
    const selectSummary = useCallback((next: Selection | null) => {
        const previous = summaryRef.current;
        if (previous && next && previous.anchor.row === next.anchor.row && previous.anchor.column === next.anchor.column &&
            previous.focus.row === next.focus.row && previous.focus.column === next.focus.column) return;
        if (next) select(null);
        summaryRef.current = next; setSummarySelection(next);
    }, [select]);
    const clearSelections = useCallback(() => { select(null); clearSummary(); }, [select,clearSummary]);
    const columnSignature = useMemo(() => JSON.stringify(visibleColumns.map(c => c.id)), [visibleColumns]);
    // Selection coordinates are in the filtered/sorted/expanded logical grid;
    // reset after changes that rearrange rows or columns, not after resizing.
    useEffect(() => { clearSelections(); setChart(null); setSummaryChart(null); }, [rowSignature, columnSignature, selectable]);
    useEffect(() => { clearSummary(); setSummaryChart(null); }, [summarySignature]);

    const deferredSelection = useDeferredValue(selection);
    const deferredSummary = useDeferredValue(summarySelection);
    const dataStats = useMemo(() => selectionStats(linearRows, visibleColumns, deferredSelection), [linearRows, visibleColumns, deferredSelection]);
    const summaryStats = useMemo(() => selectionStats(summaryRows, summaryColumns, deferredSummary), [summaryRows, summaryColumns, deferredSummary]);
    const stats = summarySelection ? summaryStats : dataStats;

    const [dialog, setDialog] = useState<DialogState | null>(null);
    const [menu, setMenu] = useState<MenuState | null>(null);
    const [filterPopup, setFilterPopup] = useState<{ id: string; anchor: HTMLElement } | null>(null);
    const openFilter = useCallback((id: string, anchor: HTMLElement) => {
        setFilterPopup(previous => previous?.id === id && previous.anchor === anchor ? null : { id, anchor });
        setMenu(null);
    }, []);
    const [notice, setNotice] = useState('');
    const {start:startEdit,render:renderEdit,key:editKey,paste:pasteEdit,saving} = useGridEditing({
        data:rows, rows:linearRows, columns:visibleColumns, getRowId, sourceChildren,
        grid:virtualRef, onEdit, notice:setNotice, selection:selectionRef,
    });
    const [exporting, setExporting] = useState(false);
    const openSettings = useCallback((columnId?: string, rowKey?: string, initialTab?: string) => {
        setMenu(null);
        setFilterPopup(null);
        setDialog(previous => ({ revision: (previous?.revision ?? 0) + 1, ...(columnId === undefined ? {} : { selectedId: columnId }), ...(rowKey === undefined ? {} : { rowKey }), ...(initialTab ? { initialTab } : {}) }));
    }, []);
    const closeSettings = useCallback(() => setDialog(null), []);

    const openTableMenu = useCallback((event: MouseEvent<HTMLElement>, columnId?: string) => {
        event.preventDefault(); event.stopPropagation();
        setFilterPopup(null);
        const rect = event.currentTarget.getBoundingClientRect();
        const x = event.clientX || rect.left + 8;
        const y = event.clientY || rect.bottom;
        setMenu({ ...menuPosition(x, y), items: [], ...(columnId === undefined ? {} : { columnId }) });
    }, []);

    useEffect(() => {
        if (!notice) return;
        const timer = window.setTimeout(() => setNotice(''), 3500);
        return () => window.clearTimeout(timer);
    }, [notice]);

    const copyRange = useCallback(async (range: Selection | null) => {
        if (!range) return;
        try {
            await clipboard(selectionTsv(linearRows, visibleColumns, range));
            setNotice('Скопировано');
        } catch { setNotice('Не удалось скопировать. Попробуйте Ctrl+C.'); }
    }, [linearRows, visibleColumns]);
    const copySummary = useCallback(async (range: Selection | null) => {
        if (!range) return;
        try { await clipboard(selectionTsv(summaryRows,summaryColumns,range)); setNotice('Скопировано'); }
        catch { setNotice('Не удалось скопировать. Попробуйте Ctrl+C.'); }
    },[summaryRows,summaryColumns]);
    const copySelection = useCallback(() => summaryRef.current ? copySummary(summaryRef.current) : copyRange(selectionRef.current), [copyRange,copySummary]);

    const exportFiltered = useCallback(async () => {
        if (exporting) return;
        setExporting(true);
        setNotice('');
        try {
            // Yield once so the busy state is painted before client-side export.
            await new Promise<void>(resolve => window.setTimeout(resolve, 0));
            const data = allFilteredRows(view.rows, view.getChildren, view.isMatch);
            if (onExport) {
                await onExport({ rows: data, columns: visibleColumns, filename: exportFilename });
            } else {
                const exportColumns = visibleColumns.filter(c => c.getExportValue || c.getValue);
                if (!exportColumns.length) throw new Error('Нет колонок с данными для экспорта');
                function* values() {
                    for (const row of data) yield exportColumns.map(c => c.getExportValue ? c.getExportValue(row) : c.getValue?.(row));
                }
                downloadXlsx(exportFilename, exportColumns.map(labelOf), values());
            }
            setNotice('Экспорт сформирован');
        } catch (error) {
            setNotice(error instanceof Error ? error.message : 'Не удалось экспортировать данные');
        } finally { setExporting(false); }
    }, [exporting, view, visibleColumns, onExport, exportFilename]);

    const scrollEdge = useCallback((direction: 'top' | 'bottom' | 'left' | 'right') => {
        const element = virtualRef.current?.getElement();
        if (!element) return;
        if (direction === 'top') element.scrollTo({ top: 0 });
        if (direction === 'bottom') element.scrollTo({ top: element.scrollHeight - element.clientHeight });
        if (direction === 'left') element.scrollTo({ left: 0 });
        if (direction === 'right') element.scrollTo({ left: element.scrollWidth - element.clientWidth });
    }, []);

    const pinRow = useCallback((id: RowId, side: RowPinSide | null) => change(s => pinGridRow(s,keyForRow(id),side)), [change]);
    const clearRowPins = useCallback(() => change(s => ({ ...s, rowPins: {} })), [change]);
    useImperativeHandle(gridRef, () => ({
        getElement: () => virtualRef.current?.getElement() ?? null,
        getViewport: () => virtualRef.current?.getViewport() ?? defaultViewport,
        scrollTo: options => virtualRef.current?.scrollTo(options),
        scrollToRow: (id, align) => virtualRef.current?.scrollToRow(id, align),
        scrollToColumn: (id, align) => virtualRef.current?.scrollToColumn(id, align),
        getState: () => stateRef.current, autoSizeColumns, setGroupBy, expandAllGroups,
        setAllGroupTotals: enabled => change(s => setAllGroupTotals(s, enabled)),
        clearSelection: clearSelections,
        pinRow, clearRowPins,
        copySelection,
        exportFiltered,
        openSettings: columnId => openSettings(columnId),
        openSettingsTab: tabId => openSettings(undefined, undefined, tabId),
        closeSettings,
    }), [select, clearSelections, copySelection, exportFiltered, openSettings, closeSettings, autoSizeColumns, setGroupBy, expandAllGroups, pinRow, clearRowPins, change]);

    const dragging = useRef<DragState | null>(null);
    const resizing = useRef<ResizeState | null>(null);
    const [resizeColumnId, setResizeColumnId] = useState<string | null>(null);
    const [resizeHoverId, setResizeHoverId] = useState<string | null>(null);
    const moving = useRef<HeaderDrag | null>(null);
    const suppressClick = useRef(0);
    const [dragVisual, setDragVisual] = useState<DragVisual | null>(null);
    const dragSourceId = dragVisual?.sourceId;
    const dragTargetId = dragVisual?.targetId;
    const dragAfter = dragVisual?.after;
    const previewWidth = dragVisual?.viewportWidth ?? 0;
    const previewScroll = dragVisual?.scrollLeft ?? 0;
    const minScrollableWidth = tableProps.minScrollableWidth ?? 80;
    const previewOffsets = useMemo(() => {
        if (!dragSourceId || !dragTargetId || dragTargetId === dragSourceId) return new Map<string, number>();
        const reordered = foldColumns(applyColumns(columns, moveColumn(columns, state, dragSourceId, dragTargetId, dragAfter)),state.collapsedGroups).items;
        return columnPreviewOffsets(
            buildColumnModel(layoutColumns, previewWidth, minScrollableWidth),
            buildColumnModel([...utilityColumns, ...reordered], previewWidth, minScrollableWidth),
            previewWidth, previewScroll,
        );
    }, [columns, state, layoutColumns, utilityColumns, dragSourceId, dragTargetId, dragAfter, previewWidth, previewScroll, minScrollableWidth]);
    const hideDragSource = Boolean(dragVisual?.snapshot);
    const columnPreview = useMemo(() => dragSourceId
        ? { offsets: previewOffsets, sourceId: dragSourceId, hideSource: hideDragSource } : undefined,
    [previewOffsets, dragSourceId, hideDragSource]);
    const beginResize = useCallback((event: PointerEvent<HTMLElement>, header: HTMLElement, id: string) => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        event.stopPropagation();
        moving.current = null;
        resizing.current = { pointerId: event.pointerId, columnId: id, x: event.clientX, width: header.getBoundingClientRect().width };
        setResizeHoverId(event.pointerType === 'mouse' ? id : null);
        setResizeColumnId(id);
    }, []);
    const move = useCallback((source: string, target: string, after = false) => {
        change(s => moveColumn(columns, s, source, target, after));
    }, [columns, change]);

    const startSelection = useCallback((event: PointerEvent<HTMLTableCellElement>, row: number, column: number) => {
        if (!selectable || event.button !== 0 || interactive(event.target)) return;
        event.preventDefault();
        const point = { row, column };
        const anchor = event.shiftKey && selectionRef.current ? selectionRef.current.anchor : point;
        select({ anchor, focus: point });
        dragging.current = { pointerId: event.pointerId, anchor, x: event.clientX, y: event.clientY };
        virtualRef.current?.getElement()?.focus({ preventScroll: true });
    }, [selectable, select]);

    const startSummarySelection = (event: PointerEvent<HTMLTableCellElement>, row: number, column: number) => {
        if (!selectable || event.button !== 0 || interactive(event.target)) return;
        event.preventDefault();
        const point = {row,column};
        const anchor = event.shiftKey && summaryRef.current ? summaryRef.current.anchor : point;
        selectSummary({anchor,focus:point});
        dragging.current = {summary:true,pointerId:event.pointerId,anchor,x:event.clientX,y:event.clientY};
        virtualRef.current?.getElement()?.focus({preventScroll:true});
    };
    const getSummaryCellProps = (id: string, column: VirtualColumn<T,P>, kind: 'overall' | 'group') => {
        const row = summaryIndexes.get(kind+':'+id), col = dataIndexes.get(column.id);
        if (!selectable || row === undefined || col === undefined) return {};
        const selected = containsCell(summarySelection,row,col);
        const point = {row,column:col};
        return {
            'data-dg-summary-row':row, 'data-dg-column':col,
            className: [selected && 'dg__selected', selected && summarySelection?.anchor.row===row && summarySelection.anchor.column===col && 'dg__anchor'].filter(Boolean).join(' '),
            onPointerDown: (event: PointerEvent<HTMLTableCellElement>) => startSummarySelection(event,row,col),
            onContextMenu: (event: MouseEvent<HTMLTableCellElement>) => {
                if (interactive(event.target)) return;
                event.preventDefault(); event.stopPropagation(); setFilterPopup(null);
                const single = {anchor:point,focus:point};
                const range = containsCell(summaryRef.current,row,col) ? summaryRef.current! : single;
                selectSummary(range);
                const focus = () => virtualRef.current?.getElement()?.focus({preventScroll:true});
                setMenu({...menuPosition(event.clientX,event.clientY),summary:true,columnId:column.id,items:[
                    {id:'copy-cell',group:'Копирование',label:'Копировать ячейку',onSelect:()=>copySummary(single)},
                    {id:'copy-range',group:'Копирование',label:'Копировать выделение',onSelect:()=>copySummary(range)},
                    {id:'chart',group:'Данные',label:'Построить график',onSelect:()=>setSummaryChart(range)},
                    {id:'select-row',group:'Строка',label:'Выделить всю строку',onSelect:()=>{selectSummary(rowSelection(row,summaryRows.length,visibleColumns.length));focus();}},
                    {id:'select-column',group:'Колонка',label:'Выделить весь столбец',onSelect:()=>{selectSummary(columnSelection(col,summaryRows.length,visibleColumns.length));focus();}},
                ]});
            },
        };
    };
    // Global pointer tracking allows dragging beyond the current virtual window
    // and resizing even if a header temporarily leaves that window.
    useEffect(() => {
        let frame = 0;
        let headerFrame = 0;
        let headerX = 0, headerY = 0;
        let cachedWidth = -1;
        let cachedModel: ReturnType<typeof buildColumnModel<VirtualColumn<T, P>>> | undefined;
        const updateHeaderTarget = (drag: HeaderDrag, x: number, y: number) => {
            const element = virtualRef.current?.getElement();
            const rect = element?.getBoundingClientRect();
            const leaf = element?.querySelector('.vt__leaf-row th[data-dg-header-id]')?.getBoundingClientRect();
            const viewportWidth = element?.clientWidth ?? 0;
            const scrollLeft = element?.scrollLeft ?? 0;
            if (!cachedModel || cachedWidth !== viewportWidth) {
                cachedModel = buildColumnModel(layoutColumns, viewportWidth, minScrollableWidth);
                cachedWidth = viewportWidth;
            }
            const hit = element && rect && leaf && y >= Math.max(leaf.top, rect.top) &&
                y <= Math.min(leaf.bottom, rect.bottom)
                ? columnAtPoint(cachedModel, x - rect.left - element.clientLeft, viewportWidth, scrollLeft)
                : undefined;
            const id = hit && dataIndexes.has(hit.position.column.id) ? hit.position.column.id : null;
            drag.targetId = id;
            drag.after = Boolean(id && hit?.after);
            setDragVisual(previous => previous && previous.targetId === id && previous.sourceId === drag.sourceId &&
                previous.after === drag.after && previous.x === x && previous.y === y &&
                previous.viewportWidth === viewportWidth && previous.scrollLeft === scrollLeft ? previous :
                { sourceId: drag.sourceId, targetId: id, after: drag.after, label: drag.label, x, y, viewportWidth, scrollLeft, snapshot: drag.snapshot });
        };
        const headerTick = () => {
            headerFrame = 0;
            const drag = moving.current, element = virtualRef.current?.getElement();
            if (!drag?.active || !element) return;
            const rect = element.getBoundingClientRect();
            const row = element.querySelector('.vt__leaf-row th[data-dg-header-id]')?.getBoundingClientRect();
            if (row && headerY >= row.top && headerY <= row.bottom && headerX >= rect.left - 10 && headerX <= rect.right + 10) {
                const right = rect.left + element.clientWidth;
                const dx = headerX < rect.left + 32 ? -Math.min(24, (rect.left + 32 - headerX) / 2)
                    : headerX > right - 32 ? Math.min(24, (headerX - right + 32) / 2) : 0;
                if (dx) element.scrollLeft += dx;
            }
            updateHeaderTarget(drag, headerX, headerY);
            headerFrame = requestAnimationFrame(headerTick);
        };
        const tick = () => {
            const drag = dragging.current, element = virtualRef.current?.getElement();
            if (drag && element) {
                const rect = element.getBoundingClientRect();
                const head = element.querySelector('thead');
                const bodyTop = Math.min(rect.bottom, Math.max(rect.top, head?.getBoundingClientRect().bottom ?? rect.top));
                const speed = (p: number, min: number, max: number) => p < min + 24
                    ? -Math.min(28, Math.max(0, (min + 24 - p) / 3))
                    : p > max - 24 ? Math.min(28, Math.max(0, (p - max + 24) / 3)) : 0;
                const dx = speed(drag.x, rect.left, rect.left + element.clientWidth);
                const dy = drag.summary && drag.y < bodyTop ? 0 : speed(drag.y, bodyTop, rect.top + element.clientHeight);
                if (dx || dy) element.scrollBy(dx, dy);
                if (element.clientHeight > 0 && element.clientWidth > 0 && (drag.summary || bodyTop < rect.top + element.clientHeight)) {
                    const x = Math.max(rect.left + 2, Math.min(rect.left + element.clientWidth - 2, drag.x));
                    const y = Math.max((drag.summary ? rect.top : bodyTop) + 1, Math.min(rect.top + element.clientHeight - 2, drag.y));
                    const cell = document.elementFromPoint(x, y)?.closest<HTMLElement>(drag.summary ? '[data-dg-summary-row][data-dg-column]' : '[data-dg-row][data-dg-column]');
                    if (cell && element.contains(cell)) {
                        const row = Number(drag.summary ? cell.dataset.dgSummaryRow : cell.dataset.dgRow), column = Number(cell.dataset.dgColumn);
                        if (Number.isInteger(row) && Number.isInteger(column)) (drag.summary ? selectSummary : select)({ anchor: drag.anchor, focus: { row, column } });
                    }
                }
                frame = requestAnimationFrame(tick);
            } else frame = 0;
        };
        const pointerMove = (event: globalThis.PointerEvent) => {
            const resize = resizing.current;
            if (resize?.pointerId === event.pointerId) {
                const width = Math.max(48, Math.min(1200, Math.round(resize.width + event.clientX - resize.x)));
                change(s => own(s.columns, resize.columnId)?.width === width ? s : ({
                    ...s, columns: { ...s.columns, [resize.columnId]: { ...own(s.columns, resize.columnId), width } },
                }));
            }
            const headerDrag = moving.current;
            if (headerDrag?.pointerId === event.pointerId) {
                if (!headerDrag.active && dragStarted(headerDrag.startX, headerDrag.startY, event.clientX, event.clientY)) {
                    headerDrag.active = true;
                    const viewport = virtualRef.current?.getElement();
                    headerDrag.snapshot = viewport ? captureColumn(viewport, headerDrag.sourceId, headerDrag.startX) : null;
                }
                if (headerDrag.active) {
                    headerX = event.clientX; headerY = event.clientY;
                    updateHeaderTarget(headerDrag, headerX, headerY);
                    if (!headerFrame) headerFrame = requestAnimationFrame(headerTick);
                }
            }
            const drag = dragging.current;
            if (drag?.pointerId === event.pointerId) {
                drag.x = event.clientX; drag.y = event.clientY;
                if (!frame) frame = requestAnimationFrame(tick);
            }
        };
        const stop = (event: globalThis.PointerEvent) => {
            if (dragging.current?.pointerId === event.pointerId) dragging.current = null;
            if (resizing.current?.pointerId === event.pointerId) {
                resizing.current = null;
                setResizeColumnId(null);
                suppressClick.current = performance.now() + 250;
            }
            const headerDrag = moving.current;
            if (headerDrag?.pointerId === event.pointerId) {
                if (headerDrag.active && event.type === 'pointerup') updateHeaderTarget(headerDrag, event.clientX, event.clientY);
                moving.current = null;
                if (headerFrame) { cancelAnimationFrame(headerFrame); headerFrame = 0; }
                setDragVisual(null);
                if (headerDrag.active) {
                    suppressClick.current = performance.now() + 250;
                    if (event.type === 'pointerup' && headerDrag.targetId && headerDrag.targetId !== headerDrag.sourceId)
                        move(headerDrag.sourceId, headerDrag.targetId, headerDrag.after);
                }
            }
        };
        const blur = () => { dragging.current = null; resizing.current = null; moving.current = null; setDragVisual(null); setResizeColumnId(null); setResizeHoverId(null); };
        const cancel = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape' && moving.current) { moving.current = null; setDragVisual(null); suppressClick.current = performance.now() + 250; } };
        window.addEventListener('keydown', cancel);
        document.addEventListener('pointermove', pointerMove);
        document.addEventListener('pointerup', stop);
        document.addEventListener('pointercancel', stop);
        window.addEventListener('blur', blur);
        return () => {
            document.removeEventListener('pointermove', pointerMove);
            document.removeEventListener('pointerup', stop);
            document.removeEventListener('pointercancel', stop);
            window.removeEventListener('blur', blur);
            window.removeEventListener('keydown', cancel);
            if (frame) cancelAnimationFrame(frame);
            if (headerFrame) cancelAnimationFrame(headerFrame);
        };
    }, [change, select, selectSummary, move, layoutColumns, dataIndexes, minScrollableWidth]);

    const openCellMenu = useCallback((event: MouseEvent<HTMLTableCellElement>, row: T, rowIndex: number, columnIndex: number, column: GridColumn<T, P>) => {
        event.preventDefault();
        event.stopPropagation();
        const point = { row: rowIndex, column: columnIndex };
        const single = { anchor: point, focus: point };
        const range = containsCell(selectionRef.current, rowIndex, columnIndex) ? selectionRef.current : single;
        if (selectable) select(range);
        setFilterPopup(null);
        const rowId = getRowId(row);
        const context: GridContext<T, P> = {
            row, rowId, column, value: column.getValue?.(row),
            copyCell: () => { void copyRange(single); },
            copySelection: () => { void copyRange(range); },
            openSettings: () => openSettings(column.id, keyForRow(rowId)),
        };
        const items: GridMenuItem[] = [
            { id: 'copy-cell', group: 'Копирование', label: 'Копировать ячейку', onSelect: () => copyRange(single) },
            { id: 'copy-range', group: 'Копирование', label: 'Копировать выделение', onSelect: () => copyRange(range) },
            { id:'chart', group:'Данные', label:'Построить график', disabled:!selectable, onSelect: () => setChart(range) },
            { id: 'select-row', group: 'Строка', label: 'Выделить всю строку', disabled: !selectable, onSelect: () => {
                select(rowSelection(rowIndex, linearRows.length, visibleColumns.length));
                virtualRef.current?.getElement()?.focus({ preventScroll: true });
            } },
            { id: 'select-column', group: 'Колонка', label: 'Выделить весь столбец', disabled: !selectable, onSelect: () => {
                select(columnSelection(columnIndex, linearRows.length, visibleColumns.length));
                virtualRef.current?.getElement()?.focus({ preventScroll: true });
            } },
            ...(getContextMenuItems?.(context) ?? []),
        ];
        setMenu({ ...menuPosition(event.clientX, event.clientY), items, columnId: column.id, rowKey: keyForRow(rowId) });
    }, [selectable, select, getRowId, copyRange, openSettings, getContextMenuItems, linearRows.length, visibleColumns.length]);

    useEffect(() => {
        if (!menu) return;
        const close = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
        const outside = (e: globalThis.PointerEvent) => {
            if (!(e.target instanceof Element) || !e.target.closest('.dg__context-menu')) setMenu(null);
        };
        window.addEventListener('keydown', close);
        window.addEventListener('pointerdown', outside);
        return () => { window.removeEventListener('keydown', close); window.removeEventListener('pointerdown', outside); };
    }, [menu]);

    const decorated = useMemo<VirtualColumn<T, P>[]>(() => effective.map(column => {
        const f = own(state.filters, column.id);
        const sortedIndex = state.sort.findIndex(rule => rule.columnId === column.id);
        const sorted = sortedIndex >= 0 ? state.sort[sortedIndex] : undefined;
        const canSort = Boolean(column.getValue) && column.sortable !== false;
        const canFilter = Boolean(column.getValue) && column.filterable !== false;
        const override = own(state.columns, column.id);
        const format = styles.get(column.id)?.format;
        const paint = styles.get(column.id)?.paint;
        const quick = f?.clauses.length === 1 && f.clauses[0].operator === 'contains' ? f.clauses[0].value : '';
        const complex = Boolean(f?.clauses.length && (f.clauses.length !== 1 || f.clauses[0].operator !== 'contains'));
        const colorStyle: CSSProperties = {
            ...(override?.background ? { backgroundColor: override.background } : {}),
            ...(override?.color ? { color: override.color, '--dg-column-color': override.color } as CSSProperties : {}),
        };
        const updateQuick = (value: string) => change(s => ({
            ...s, filters: { ...s.filters, [column.id]: {
                ...own(s.filters,column.id), mode:'and', clauses:value ? [{operator:'contains',value}] : [],
            } },
        }));
        return {
            ...column,
            renderCell: context => renderEdit?.(context,dataIndexes.get(column.id) ?? -1) ??
                (format && column.getValue ? format(column.getValue(context.row)) : column.renderCell(context)),
            header: (
                <div className="dg__header">
                    <span className="dg__header-label">{column.header}</span>
                    {sorted && <span className="dg__sort-mark"><GridIcon name={sorted.direction === 'asc' ? 'up' : 'down'} /><small>{sortedIndex + 1}</small></span>}
                    <button type="button" className="dg__header-menu dg__icon-button" aria-label={'Меню ' + labelOf(column)}
                        title="Меню колонки" onClick={event => openTableMenu(event, column.id)}><GridIcon name="more" /></button>
                </div>
            ),
            headerAdornment: column.resizable !== false ? (
                <span role="separator" aria-orientation="vertical" aria-label={'Ширина ' + labelOf(column)}
                    className="dg__resize" tabIndex={0}
                    title="Двойной клик — подобрать ширину"
                    onDoubleClick={event => {
                        event.preventDefault(); event.stopPropagation();
                        autoSizeColumns([column.id]);
                    }}
                    onKeyDown={event => {
                        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                            event.preventDefault(); event.stopPropagation();
                            const width = Math.max(48, Math.min(1200, (event.currentTarget.closest('th')?.getBoundingClientRect().width ?? column.width) + (event.key === 'ArrowRight' ? 10 : -10)));
                            change(s => ({ ...s, columns: { ...s.columns, [column.id]: { ...own(s.columns, column.id), width } } }));
                        }
                    }}
                    onPointerDown={event => {
                        const header = event.currentTarget.closest('th');
                        if (header) beginResize(event, header, column.id);
                    }} />
            ) : null,
            headerProps: {
                ...column.headerProps,
                ...{ 'data-dg-header-id': column.id, 'data-dg-resizable': column.resizable !== false ? 'true' : 'false' },
                tabIndex: column.headerProps?.tabIndex ?? (canSort ? 0 : undefined),
                title: column.headerProps?.title ?? (canSort ? 'Клик — сортировка; Shift+клик — мультисортировка; перетаскивание — порядок колонок' : 'Перетащите колонку'),
                className: [column.headerProps?.className, 'dg__draggable-header',
                    resizeColumnId === column.id ? 'dg__header--resizing' : '',
                    resizeHoverId === column.id ? 'dg__header--resize-hover' : '',
                    dragSourceId === column.id ? 'dg__header--dragging' : '',
                    dragTargetId === column.id && dragSourceId !== column.id ? (dragAfter ? 'dg__header--drop-after' : 'dg__header--drop-before') : '',
                ].filter(Boolean).join(' '),
                ...((canSort && sorted) ? { 'aria-sort': sortedIndex === 0 ? (sorted.direction === 'asc' ? 'ascending' : 'descending') : 'other' } as const : {}),
                style: { ...column.headerProps?.style, ...colorStyle },
                onDragStart: event => { column.headerProps?.onDragStart?.(event); if (!interactive(event.target)) event.preventDefault(); },
                onPointerDown: event => {
                    column.headerProps?.onPointerDown?.(event);
                    if (event.defaultPrevented || event.button !== 0 || !event.isPrimary || interactive(event.target)) return;
                    const header = event.currentTarget;
                    const resizeTarget = headerResizeTarget(header, event.clientX);
                    if (resizeTarget?.dataset.dgHeaderId) {
                        beginResize(event, resizeTarget, resizeTarget.dataset.dgHeaderId);
                        return;
                    }
                    setResizeHoverId(null);
                    moving.current = { pointerId: event.pointerId, sourceId: column.id, label: labelOf(column),
                        startX: event.clientX, startY: event.clientY, active: false, targetId: null, after: false };
                },
                onDoubleClick: event => {
                    column.headerProps?.onDoubleClick?.(event);
                    if (event.defaultPrevented || interactive(event.target)) return;
                    const id = headerResizeTarget(event.currentTarget, event.clientX)?.dataset.dgHeaderId;
                    if (id) { event.preventDefault(); autoSizeColumns([id]); }
                },
                onPointerMove: event => {
                    column.headerProps?.onPointerMove?.(event);
                    if (moving.current?.active || resizing.current) return;
                    const target = event.target instanceof Element && event.target.closest('.dg__resize')
                        ? event.currentTarget
                        : interactive(event.target) ? null : headerResizeTarget(event.currentTarget, event.clientX);
                    setResizeHoverId(target?.dataset.dgHeaderId ?? null);
                    event.currentTarget.style.cursor = target ? 'col-resize' : '';
                },
                onPointerLeave: event => {
                    column.headerProps?.onPointerLeave?.(event);
                    event.currentTarget.style.cursor = '';
                    setResizeHoverId(null);
                },
                onClick: event => {
                    if (interactive(event.target)) return;
                    if (performance.now() < suppressClick.current) { event.preventDefault(); event.stopPropagation(); return; }
                    column.headerProps?.onClick?.(event);
                    if (!event.defaultPrevented && canSort) change(s => ({ ...s, sort: nextSort(s.sort, column.id, event.shiftKey) }));
                },
                onKeyDown: event => {
                    column.headerProps?.onKeyDown?.(event);
                    if (!event.defaultPrevented && event.target === event.currentTarget && canSort && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault(); event.stopPropagation();
                        change(s => ({ ...s, sort: nextSort(s.sort, column.id, event.shiftKey) }));
                    }
                },
                onContextMenu: event => {
                    column.headerProps?.onContextMenu?.(event);
                    if (!event.defaultPrevented) { openTableMenu(event, column.id); }
                },
            },
            filterContent: canFilter ? (
                <div className="dg__quick-filter">
                    <input aria-label={'Фильтр ' + labelOf(column)} title={complex ? 'Открыть условия фильтра' : undefined}
                        value={quick} readOnly={complex} onChange={event => updateQuick(event.target.value)}
                        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (complex) openFilter(column.id, event.currentTarget); } }}
                        onClick={event => { if (complex) openFilter(column.id, event.currentTarget); }} />
                    <button type="button" className={'dg__icon-button' + (activeFilter(f) ? ' is-active' : '')} title={activeFilter(f) ? 'Условий: ' + (f?.clauses.length ?? 0) + (f?.selectedKeys ? ' · Значений: ' + f.selectedKeys.length : '') : 'Мультифильтр'}
                        aria-label={'Мультифильтр ' + labelOf(column)} onClick={event => openFilter(column.id, event.currentTarget)}>
                        <GridIcon name="filter" />
                    </button>
                </div>
            ) : null,
            cellProps: context => {
                const props = column.cellProps?.(context) ?? {};
                const painted = paint?.(context.row);
                const index = dataIndexes.get(column.id) ?? -1;
                const selected = selectable && containsCell(selection, context.index, index);
                const anchor = selected && selection?.anchor.row === context.index && selection.anchor.column === index;
                const data = { 'data-dg-row': context.index, 'data-dg-column': index, 'data-dg-column-id': column.id };
                const result: TdHTMLAttributes<HTMLTableCellElement> = {
                    ...props, ...data,
                    className: [props.className, selected ? 'dg__selected' : '', anchor ? 'dg__anchor' : '', (painted?.color || override?.color) ? 'dg__colored-text' : '', painted?.bar ? 'dg__bar' : '',
                        dragSourceId === column.id ? 'dg__cell--dragging' : '',
                        dragTargetId === column.id && dragSourceId !== column.id ? (dragAfter ? 'dg__cell--drop-after' : 'dg__cell--drop-before') : '',
                    ].filter(Boolean).join(' '),
                    style: { ...props.style, ...colorStyle,
                        ...(painted?.backgroundColor ? { backgroundColor:painted.backgroundColor } : {}),
                        ...(painted?.color ? { color:painted.color, '--dg-column-color':painted.color } : {}),
                        ...(painted?.bar ? { '--dg-bar':painted.bar } : {}),
                    } as CSSProperties,
                    onPointerDown: event => {
                        props.onPointerDown?.(event);
                        if (!event.defaultPrevented) startSelection(event, context.index, index);
                    },
                    onDoubleClick: event => {
                        props.onDoubleClick?.(event);
                        if (!event.defaultPrevented && !interactive(event.target) && startEdit(context.index, index)) event.preventDefault();
                    },
                    onContextMenu: event => {
                        props.onContextMenu?.(event);
                        if (!event.defaultPrevented) openCellMenu(event, context.row, context.index, index, column);
                    },
                };
                return result;
            },
        };
    }), [effective, state.filters, state.sort, state.columns, selectable, selection, change, openTableMenu, startSelection, openCellMenu, beginResize, resizeColumnId, resizeHoverId, dragSourceId, dragTargetId, dragAfter, dataIndexes, openFilter, styles, autoSizeColumns, startEdit, renderEdit]);

    const renderedColumns = useMemo(() => [...utilityColumns, ...decorated], [utilityColumns, decorated]);
    const popupColumn = filterPopup ? effective.find(c => c.id === filterPopup.id && !c.hidden) : undefined;

    const getPresentationRowProps = useCallback<NonNullable<DataGridProps<T, P>['getRowProps']>>(context => {
        const props = tableProps.getRowProps?.(context) ?? {};
        return view.activeFilters && !view.isMatch(context.row)
            ? { ...props, className: [props.className, 'dg__context-row'].filter(Boolean).join(' '), title: 'Родитель совпавшей строки' }
            : props;
    }, [tableProps.getRowProps, view]);

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        containerProps?.onKeyDown?.(event);
        if (event.defaultPrevented || !selectable || interactive(event.target)) return;
        if (summaryRef.current) {
            const current = summaryRef.current;
            if (event.key === 'Escape') { clearSelections(); return; }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
                event.preventDefault();
                selectSummary({anchor:{row:0,column:0},focus:{row:summaryRows.length-1,column:visibleColumns.length-1}});
                return;
            }
            const delta = ({ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]} as Record<string,number[]>)[event.key];
            if (delta && summaryRows.length && visibleColumns.length) {
                event.preventDefault();
                const point = {row:Math.max(0,Math.min(summaryRows.length-1,current.focus.row+delta[0])),
                    column:Math.max(0,Math.min(visibleColumns.length-1,current.focus.column+delta[1]))};
                selectSummary({anchor:event.shiftKey?current.anchor:point,focus:point});
                virtualRef.current?.scrollToColumn(visibleColumns[point.column].id);
            }
            return;
        }
        if (editKey(event)) return;
        const current = selectionRef.current;
        if (event.key === 'Escape') { select(null); return; }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && linearRows.length && visibleColumns.length) {
            event.preventDefault();
            select({ anchor: { row: 0, column: 0 }, focus: { row: linearRows.length - 1, column: visibleColumns.length - 1 } });
            return;
        }
        const offset = ({ ArrowLeft: [0,-1], ArrowRight: [0,1], ArrowUp: [-1,0], ArrowDown: [1,0] } as Record<string, number[]>)[event.key];
        if (!offset || !linearRows.length || !visibleColumns.length) return;
        event.preventDefault();
        const point = current ? {
            row: Math.max(0, Math.min(linearRows.length - 1, current.focus.row + offset[0])),
            column: Math.max(0, Math.min(visibleColumns.length - 1, current.focus.column + offset[1])),
        } : { row: 0, column: 0 };
        select({ anchor: event.shiftKey && current ? current.anchor : point, focus: point });
        virtualRef.current?.scrollToRow(getRowId(linearRows[point.row]));
        virtualRef.current?.scrollToColumn(visibleColumns[point.column].id);
    };
    const mergedContainerProps: HTMLAttributes<HTMLDivElement> = {
        ...containerProps,
        tabIndex: containerProps?.tabIndex ?? 0,
        onKeyDown,
        onPaste: event => {
            containerProps?.onPaste?.(event);
            if (!event.defaultPrevented && selectable && !interactive(event.target)) { if (summaryRef.current) event.preventDefault(); else pasteEdit(event); }
        },
        onCopy: event => {
            containerProps?.onCopy?.(event);
            if (!event.defaultPrevented && selectable && (selectionRef.current || summaryRef.current) && !interactive(event.target)) {
                event.preventDefault();
                event.clipboardData.setData('text/plain', summaryRef.current ? selectionTsv(summaryRows,summaryColumns,summaryRef.current) : selectionTsv(linearRows, visibleColumns, selectionRef.current));
                setNotice('Скопировано');
            }
        },
        onContextMenu: event => {
            containerProps?.onContextMenu?.(event);
            if (!event.defaultPrevented) openTableMenu(event);
        },
    };

    const menuGroups = (() => {
        if (!menu) return [];
        const columnIndex = menu.columnId === undefined ? undefined : dataIndexes.get(menu.columnId);
        const target = columnIndex !== undefined ? visibleColumns[columnIndex] : undefined;
        const focusViewport = () => virtualRef.current?.getElement()?.focus({ preventScroll: true });
        const items: GridMenuItem[] = [
            { id: 'settings', group: 'Таблица', label: 'Настройки таблицы', onSelect: () => openSettings(menu.columnId, menu.rowKey) },
            { id: 'totals', group: 'Таблица', label: 'Строка итогов', checked: Boolean(state.showTotals), keepOpen: true,
                onSelect: () => change(s => ({ ...s, showTotals: !s.showTotals })) },
            ...(menu.rowKey !== undefined ? (['top','bottom',null] as const).map(side => ({
                id: 'row-pin-' + side, group: 'Строка',
                label: side === 'top' ? 'Закрепить сверху' : side === 'bottom' ? 'Закрепить снизу' : 'Открепить строку',
                checked: side !== null && own(state.rowPins ?? {}, menu.rowKey!) === side,
                disabled: side === null && !own(state.rowPins ?? {}, menu.rowKey!),
                onSelect: () => change(s => pinGridRow(s, menu.rowKey!, side)),
            })) : []),
            ...(target && !menu.rowKey && !menu.summary ? [
                ...(target.resizable !== false && (target.getValue || target.getAutoSizeText) ? [
                    { id:'fit', group:'Колонка', label:'Подобрать ширину', onSelect:() => autoSizeColumns([target.id]) }
                ] : []),
                { id:'fit-all', group:'Колонка', label:'Автоширина видимых колонок', onSelect:() => autoSizeColumns() },
                ...(target.getValue && target.groupable !== false ? [{
                    id:'group', group:'Колонка', label:'Группировать по колонке', checked:levels.some(c => c.id === target.id),
                    onSelect: () => setGroupBy(levels.some(c => c.id === target.id) ?
                        levels.filter(c => c.id !== target.id).map(c => c.id) : [...levels.map(c => c.id),target.id]),
                }] : []),
                ...(target.getValue ? [{id:'format', group:'Колонка', label:'Условное форматирование', onSelect:() => openSettings(target.id,undefined,'format')}] : []),
            ] : []),
            ...(levels.length ? [
                { id: 'collapse-groups', group: 'Группа', label: 'Свернуть все группы', onSelect: () => expandAllGroups(false) },
                { id: 'expand-groups', group: 'Группа', label: 'Раскрыть все группы', onSelect: () => expandAllGroups(true) },
                { id: 'reset-group-filters', group: 'Группа', label: 'Сбросить фильтры групп', disabled: !(state.groupFilters??[]).length, onSelect: () => change(s=>({...s,groupFilters:[]})) },
                { id: 'hide-group-totals', group: 'Группа', label: 'Скрыть все итоги', onSelect: () => change(s => setAllGroupTotals(s, false)) },
                { id: 'show-group-totals', group: 'Группа', label: 'Показать все итоги', onSelect: () => change(s => setAllGroupTotals(s, true)) },
            ] : []),
            { id: 'reset-filters', group: 'Данные', label: 'Сбросить фильтры',
                disabled: !view.activeFilters, onSelect: () => change(s => ({ ...s, filters: {}, groupFilters: [], search:'' })) },
            { id: 'reset-sort', group: 'Данные', label: 'Сбросить сортировки',
                disabled: !state.sort.length, onSelect: () => change(s => ({ ...s, sort: [] })) },
            ...(!menu.rowKey && !menu.summary && columnIndex !== undefined ? [{
                id: 'select-header-column', group: 'Колонка', label: 'Выделить весь столбец', disabled: !selectable || !linearRows.length,
                onSelect: () => { select(columnSelection(columnIndex, linearRows.length, visibleColumns.length)); focusViewport(); },
            }] : []),
            ...menu.items,
            { id: 'export', group: 'Данные', label: exporting ? 'Экспорт…' : queryMode==='manual' && !onExport ? 'Выгрузить страницу в Excel' : 'Выгрузить в Excel', disabled: exporting, onSelect: exportFiltered },
        ];
        const groups = new Map<string, GridMenuItem[]>();
        for (const item of items) {
            const group = item.group ?? 'Дополнительно';
            if (!groups.has(group)) groups.set(group, []);
            groups.get(group)!.push(item);
        }
        return [...groups].sort(([a],[b]) => { const order = ['Таблица','Данные','Группа','Строка','Колонка','Копирование']; return (order.includes(a)?order.indexOf(a):99)-(order.includes(b)?order.indexOf(b):99); });
    })();
    return (
        <div className={['dg', selectable && 'dg--selectable', gridClassName].filter(Boolean).join(' ')}>
            <VirtualTable<T, P>
                {...tableProps}
                containerProps={mergedContainerProps}
                className={[tableProps.className, 'dg__viewport', 'dg__scrollbars--' + state.scrollbars].filter(Boolean).join(' ')}
                rows={view.rows}
                rowLayout={layout}
                renderGroupRow={renderGroupRow}
                renderGroupSummaryCell={renderGroupSummaryCell}
                renderColumnGroup={renderColumnGroup}
                columns={renderedColumns}
                {...(showExpanderColumn ? { expanderColumnId: expanderId, indentSize: 0 } : _legacyExpanderColumnId ? { expanderColumnId: _legacyExpanderColumnId } : {})}
                getSummaryCellProps={getSummaryCellProps}
                summaryRows={customSummaryRows}
                rowPins={state.rowPins}
                columnPreview={columnPreview}
                getRowId={getRowId}
                getChildren={view.getChildren}
                canExpand={filteredCanExpand}
                rowHeight={effectiveHeight}
                getRowProps={getPresentationRowProps}
                expandedIds={expanded}
                onExpandedChange={expansionChange}
                expandOnRowClick={!selectable && expandOnRowClick === true}
                showGroups={state.showGroups}
                showFilters={state.showFilters}
                apiRef={virtualRef}
                {...(onViewportChange ? { onViewportChange } : {})}
            />
            <div className="dg__status" aria-live="polite" onContextMenu={event => openTableMenu(event)}>
                <span>{queryMode==='manual'?'На странице: ':'Строк: '}{numberFormat.format(linearRows.length)}</span>
                {queryMode==='manual' && <span className="dg__muted">Итоги и группы в пределах страницы</span>}
                <span>Столбцов: {numberFormat.format(visibleColumns.length)}</span>
                {saving && <span>Сохранение…</span>}
                {!!levels.length && <>
                    <button type="button" className="dg__status-action" onClick={() => openSettings(undefined,undefined,'groups')}>Группировка · {levels.length}</button>
                </>}
                {view.activeFilters > 0 && <button type="button" className="dg__status-action" onClick={() => openSettings(undefined,undefined,'filters')}>Фильтры · {view.activeFilters}</button>}
                {formulas.errors.size > 0 && <button type="button" className="dg__status-action" onClick={() => openSettings(undefined,undefined,'formulas')}>Ошибки формул · {formulas.errors.size}</button>}
                {selectable && (selection || summarySelection) && <>
                    <span className="dg__status-divider" />
                    <span>Ячеек: {numberFormat.format(stats.count)}</span>
                    <span>Заполнено: {numberFormat.format(stats.nonEmpty)}</span>
                    {stats.numbers > 0 && <>
                        <span>Сумма: {numberFormat.format(stats.sum)}</span>
                        <span>Среднее: {numberFormat.format(stats.average ?? 0)}</span>
                        <span>Мин.: {numberFormat.format(stats.min ?? 0)}</span>
                        <span>Макс.: {numberFormat.format(stats.max ?? 0)}</span>
                    </>}
                    <span className="dg__spacer" />
                    {stats.numbers > 0 && <button type="button" onClick={() => summarySelection ? setSummaryChart(summarySelection) : setChart(selection)}>График</button>}
                    <button type="button" onClick={() => void copySelection()}>Копировать</button>
                    <button type="button" className="dg__icon-button" aria-label="Снять выделение" onClick={clearSelections}><GridIcon name="close" /></button>
                </>}
                {showSettingsButton && <>
                    <span className="dg__spacer" />
                    <button type="button" className="dg__status-action dg__settings-launch"
                        onClick={() => openSettings(undefined, undefined, settingsDefaultTab)}>
                        <GridIcon name="settings" /> Настройки
                    </button>
                </>}
            </div>
            {notice && <div className="dg__notice" role="status">{notice}</div>}
            {summaryChart && <SelectionChart rows={summaryRows} columns={summaryColumns} selection={summaryChart} close={() => setSummaryChart(null)} />}
            {chart && <SelectionChart rows={linearRows} columns={visibleColumns.map(c => ({...c,label:labelOf(c)}))}
                selection={chart} close={() => setChart(null)} />}
            {dialog && (
                <GridSettings
                    key={dialog.revision}
                    customTabs={settingsTabs}
                    portalTarget={settingsPortalTarget?.() ?? undefined}
                    pivot={<PivotPanel load={pivotRows} columns={labeled} config={state.pivot}
                        save={pivot => change(s => ({...s,pivot}))} />}
                    manual={queryMode==='manual'} customSummary={Boolean(getSummaryRows)} customGroupSummary={Boolean(getGroupSummaryRows)} fit={autoSizeColumns} expand={expandAllGroups} facets={facets}
                    columns={configured.map(c => ({
                        hasValue: Boolean(c.getValue), calculated: formulas.computed.some(f => f.id === c.id),
                        noAggregate:c.aggregate === false, weightColumnId:c.weightColumnId,
                        defaultAggregate:typeof c.aggregate === 'function' || c.aggregate === false ? undefined : c.aggregate ?? 'sum',
                        groupable:Boolean(c.getValue) && c.groupable !== false,
                        id: c.id, label: labelOf(c), width: c.width, pin: c.pin, hidden: c.hidden, group: c.group, category: c.category,
                        canFilter: Boolean(c.getValue) && c.filterable !== false,
                        canSort: Boolean(c.getValue) && c.sortable !== false,
                        hideable: c.hideable !== false, resizable: c.resizable !== false,
                    }))}
                    presets={presets} setPresets={setPresets}
                    managedFormulas={managedFormulas} previewFormula={previewFormula} state={state} initialTab={dialog.initialTab ?? (dialog.selectedId ? 'table' : settingsDefaultTab)} selectedId={dialog.selectedId} rowKey={dialog.rowKey}
                    rowHeight={typeof rowHeight === 'number' ? rowHeight : 48}
                    change={change} move={move} close={closeSettings} reset={reset}
                    exportData={() => void exportFiltered()} scroll={scrollEdge}
                />
            )}
            {filterPopup && popupColumn && <FilterPopover key={popupColumn.id} label={labelOf(popupColumn)}
                manual={queryMode==='manual'} load={() => facets(popupColumn.id)} anchor={filterPopup.anchor} filter={own(state.filters, popupColumn.id) ?? emptyFilter()}
                close={() => setFilterPopup(null)} apply={filter => {
                    change(s => ({ ...s, filters: { ...s.filters, [popupColumn.id]: filter } }));
                    setFilterPopup(null);
                }} />}
            {dragVisual?.snapshot && <ColumnDragPreview snapshot={dragVisual.snapshot} x={dragVisual.x} />}
            {dragVisual && !dragVisual.snapshot && createPortal(
                <div className="dg__drag-preview" aria-hidden="true"
                    style={{ left: Math.min(dragVisual.x + 12, Math.max(0, window.innerWidth - 200)), top: dragVisual.y + 14 }}>
                    {dragVisual.label}
                </div>, document.body,
            )}
            {menu && <GridContextMenu key={menu.x+':'+menu.y} x={menu.x} y={menu.y} groups={menuGroups}
                close={() => setMenu(null)} onError={error=>setNotice(error instanceof Error ? error.message : 'Ошибка действия')} />}
        </div>
    );
}
