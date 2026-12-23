import {
    memo,
    useCallback,
    useLayoutEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from 'react';
import type { CSSProperties, MouseEvent, KeyboardEvent } from 'react';

import {
    buildColumnModel,
    buildRowModel,
    getWindow,
    positiveSize,
    partitionPinnedRows,
} from './model.js';
import type { ColumnPosition, RowId, RowPosition } from './model.js';
import type { CellContext, RowContext, VirtualColumn, VirtualTableProps, TableViewport, ScrollAlignment } from './types.js';

import './VirtualTable.css';

type ColumnSlot<T, P> =
    | { kind: 'column'; key: string; position: ColumnPosition<VirtualColumn<T, P>>; width: number }
    | { kind: 'gap'; key: string; width: number };

function joinClasses(...classes: (string | false | undefined)[]): string {
    return classes.filter(Boolean).join(' ');
}

function pinClass(position: { pin: 'left' | 'right' | undefined; edge: boolean }): string {
    return joinClasses(
        position.pin && 'vt__pinned',
        position.pin && `vt__pinned--${position.pin}`,
        position.edge && 'vt__pin-edge',
    );
}

type ColumnPreview<T, P> = VirtualTableProps<T, P>['columnPreview'];

function previewClass<T, P>(preview: ColumnPreview<T, P>, id: string): string {
    if (!preview) return '';
    return joinClasses('vt__preview-cell', preview.hideSource && preview.sourceId === id && 'vt__preview-source');
}
function previewStyle<T, P>(preview: ColumnPreview<T, P>, id: string): CSSProperties {
    if (!preview || preview.sourceId === id) return {};
    return { '--vt-preview-x': `${preview.offsets.get(id) ?? 0}px` } as CSSProperties;
}

function pinStyle(position: { pin: 'left' | 'right' | undefined; offset: number }): CSSProperties {
    if (!position.pin) return {};
    return position.pin === 'left' ? { left: position.offset } : { right: position.offset };
}

// Only two gap columns are needed, regardless of the total number of dates.
function buildSlots<T, P>(
    model: ReturnType<typeof buildColumnModel<VirtualColumn<T, P>>>,
    start: number,
    end: number,
): ColumnSlot<T, P>[] {
    const slots: ColumnSlot<T, P>[] = [];
    const append = (positions: ColumnPosition<VirtualColumn<T, P>>[]) => {
        for (const position of positions) {
            slots.push({ kind: 'column', key: 'column:' + position.column.id, position, width: position.width });
        }
    };
    append(model.left);
    const middleStart = model.middle[0]?.start ?? 0;
    const middleEnd = model.middle[model.middle.length - 1]?.end ?? middleStart;
    const before = (model.middle[start]?.start ?? middleEnd) - middleStart;
    const after = middleEnd - (model.middle[end - 1]?.end ?? middleStart);
    if (before) slots.push({ kind: 'gap', key: 'gap:before', width: before });
    append(model.middle.slice(start, end));
    if (after) slots.push({ kind: 'gap', key: 'gap:after', width: after });
    append(model.right);
    return slots;
}

interface GroupSlot {
    key: string;
    count: number;
    label: string;
    gap: boolean;
    pin: 'left' | 'right' | undefined;
    offset: number;
    edge: boolean;
    index: number;
}

function buildGroupSlots<T, P>(slots: readonly ColumnSlot<T, P>[]): GroupSlot[] {
    const groups: GroupSlot[] = [];
    for (const slot of slots) {
        if (slot.kind === 'gap') {
            groups.push({ key: slot.key, count: 1, label: '', gap: true, pin: undefined, offset: 0, edge: false, index: 0 });
            continue;
        }
        const position = slot.position;
        const label = position.column.group ?? '';
        const previous = groups[groups.length - 1];
        if (previous && !previous.gap && previous.label === label && label &&
            previous.pin === position.pin && previous.count < 1000) {
            previous.count++;
            previous.edge ||= position.edge;
            if (position.pin === 'right') previous.offset = position.offset;
        } else {
            groups.push({
                key: slot.key, count: 1, label, gap: false,
                pin: position.pin, offset: position.offset, edge: position.edge,
                index: position.index,
            });
        }
    }
    return groups;
}

function scrollOffset(start: number, end: number, current: number, size: number, align: ScrollAlignment) {
    if (align === 'start') return start;
    if (align === 'end') return end - size;
    if (align === 'center') return (start + end - size) / 2;
    if (start < current) return start;
    if (end > current + size) return end - size;
    return current;
}

function SpacerRow({ height, columns }: { height: number; columns: number }) {
    if (height <= 0) return null;
    // HTML colSpan is limited to 1000; support large nonvirtual column sets too.
    return (
        <tr className="vt__row-spacer" aria-hidden="true" style={{ height }}>
            {Array.from({ length: Math.ceil(columns / 1000) }, (_, index) => (
                <td key={index} colSpan={Math.min(1000, columns - index * 1000)} style={{ height }} />
            ))}
        </tr>
    );
}

interface BodyRowProps<T, P> {
    position: RowPosition<T>;
    slots: ColumnSlot<T, P>[];
    toggle: (id: RowId) => void;
    prepareRow: VirtualTableProps<T, P>['prepareRow'];
    getRowProps: VirtualTableProps<T, P>['getRowProps'];
    expandOnRowClick: boolean;
    expanderColumnId: string | undefined;
    expandLabel: VirtualTableProps<T, P>['expandLabel'];
    renderExpander: VirtualTableProps<T, P>['renderExpander'];
    indentSize: number;
    headerRows: number;
    physicalIndex: number;
    rowPin?: { side: 'top' | 'bottom'; offset: number } | undefined;
    columnPreview: ColumnPreview<T, P>;
}

function isInteractive(target: EventTarget | null): boolean {
    return target instanceof Element && Boolean(target.closest(
        'button, a, input, select, textarea, [role="button"], [contenteditable="true"], [data-vt-no-toggle]',
    ));
}

function BodyRow<T, P>({
    position, slots, toggle, prepareRow, getRowProps,
    expandOnRowClick, expanderColumnId, expandLabel, renderExpander, indentSize, headerRows, physicalIndex, columnPreview, rowPin,
}: BodyRowProps<T, P>) {
    const prepared = useMemo(() => prepareRow?.(position.row), [prepareRow, position.row]);
    const toggleExpanded = useCallback(() => toggle(position.id), [toggle, position.id]);
    const context: RowContext<T, P> = { ...position, prepared, toggleExpanded };

    const rowProps = getRowProps?.(context) ?? {};
    const rowClickable = expandOnRowClick && position.expandable;

    const onClick = (event: MouseEvent<HTMLTableRowElement>) => {
        rowProps.onClick?.(event);
        if (!event.defaultPrevented && rowClickable && !isInteractive(event.target)) toggleExpanded();
    };
    const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
        rowProps.onKeyDown?.(event);
        if (!event.defaultPrevented && rowClickable && event.target === event.currentTarget &&
            (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            toggleExpanded();
        }
    };

    return (
        <tr
            {...rowProps}
            className={joinClasses(
                'vt__row',
                position.index % 2 === 1 && 'vt__row--striped',
                position.depth === 0 && 'vt__row--root',
                position.depth > 0 && 'vt__row--child',
                position.expanded && 'vt__row--expanded',
                position.isLastInGroup && 'vt__row--group-end',
                rowClickable && 'vt__row--clickable',
                rowPin && 'vt__row--pinned-' + rowPin.side,
                rowProps.className,
            )}
            style={{
                ...rowProps.style,
                height: position.height,
                '--vt-row-height': `${position.height}px`,
                ...(rowPin ? { '--vt-row-pin-offset': `${rowPin.offset}px` } : {}),
            } as CSSProperties}
            aria-rowindex={physicalIndex + headerRows + 1}
            aria-expanded={position.expandable ? position.expanded : undefined}
            tabIndex={rowProps.tabIndex ?? (rowClickable && !expanderColumnId ? 0 : undefined)}
            onClick={rowProps.onClick || rowClickable ? onClick : undefined}
            onKeyDown={rowProps.onKeyDown || rowClickable ? onKeyDown : undefined}
        >
            {slots.map(slot => {
                if (slot.kind === 'gap') return <td key={slot.key} className="vt__column-gap" aria-hidden="true" />;

                const columnPosition = slot.position;
                const column = columnPosition.column;
                const cellContext: CellContext<T, P> = {
                    ...context,
                    column,
                    columnIndex: columnPosition.index,
                };
                const props = column.cellProps?.(cellContext) ?? {};
                const isExpander = column.id === expanderColumnId;
                const alignment = column.align ?? 'center';

                return (
                    <td
                        {...props}
                        key={slot.key}
                        className={joinClasses(
                            'vt__cell',
                            pinClass(columnPosition),
                            column.className,
                            props.className,
                            previewClass(columnPreview, column.id),
                        )}
                        style={{ ...props.style, ...pinStyle(columnPosition), ...previewStyle(columnPreview, column.id) }}
                        aria-colindex={columnPosition.index + 1}
                        colSpan={1}
                        rowSpan={1}
                    >
                        <div
                            className={joinClasses('vt__content', `vt__content--${alignment}`)}
                            style={isExpander && position.depth > 0
                                ? { paddingInlineStart: Math.max(0, position.depth * indentSize) }
                                : undefined}
                        >
                            {isExpander && position.expandable && (
                                <button
                                    type="button"
                                    className="vt__expander"
                                    aria-label={expandLabel?.(context) ?? (position.expanded ? 'Свернуть строку' : 'Раскрыть строку')}
                                    aria-expanded={position.expanded}
                                    onClick={event => {
                                        event.stopPropagation();
                                        toggleExpanded();
                                    }}
                                >
                                    {renderExpander?.(context) ?? (
                                        <span className={joinClasses('vt__chevron', position.expanded && 'vt__chevron--expanded')} aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d="m9 6 6 6-6 6" /></svg></span>
                                    )}
                                </button>
                            )}
                            <div className="vt__value">{column.renderCell(cellContext)}</div>
                        </div>
                    </td>
                );
            })}
        </tr>
    );
}

const MemoBodyRow = memo(BodyRow) as typeof BodyRow;

/**
 * A generic virtualized table. Rows and columns must have stable unique ids.
 * The scroll container must have a bounded height (set by CSS or style).
 */
export function VirtualTable<T, P = undefined>({
    rows, columns, getRowId, getChildren, canExpand, rowLayout, renderGroupRow, renderGroupSummaryCell, getSummaryCellProps, renderColumnGroup,
    rowHeight = 48, headerHeight: headerHeightProp = 38,
    stickyHeader = true, showHeader = true,
    showGroups = false, showFilters = false, groupHeaderHeight = 28, filterHeight = 34, summary, summaryRows, rowPins, columnPreview,
    apiRef, onViewportChange, containerProps,
    virtualization, minScrollableWidth = 80,
    expandedIds, defaultExpandedIds, onExpandedChange,
    expandOnRowClick = false, expanderColumnId, expandLabel, renderExpander, indentSize = 12,
    prepareRow, getRowProps,
    emptyState = 'Нет данных',
    className, style, tableClassName, ariaLabel,
}: VirtualTableProps<T, P>) {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const [viewport, setViewport] = useState<TableViewport>({ top: 0, left: 0, width: 0, height: 0 });
    const [localExpanded, setLocalExpanded] = useState<ReadonlySet<RowId>>(
        () => new Set(defaultExpandedIds),
    );
    const expanded = expandedIds ?? localExpanded;

    const toggle = useCallback((id: RowId) => {
        const next = new Set(expanded);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        if (expandedIds === undefined) setLocalExpanded(next);
        onExpandedChange?.(next);
    }, [expanded, expandedIds, onExpandedChange]);

    const fullRowModel = useMemo<import('./model.js').RowLayout<T>>(() => rowLayout ?? buildRowModel({
        rows, getRowId, getChildren, canExpand, rowHeight, expandedIds: expanded,
    }), [rowLayout, rows, getRowId, getChildren, canExpand, rowHeight, expanded]);

    const requestedPins = useMemo(() => partitionPinnedRows(fullRowModel, rowPins), [fullRowModel, rowPins]);
    const columnModel = useMemo(
        () => buildColumnModel(columns, viewport.width, minScrollableWidth),
        [columns, viewport.width, minScrollableWidth],
    );

    useLayoutEffect(() => {
        const element = wrapperRef.current;
        if (!element) return;
        let frame: number | null = null;
        const measure = () => {
            const next: TableViewport = {
                top: element.scrollTop,
                left: element.scrollLeft,
                width: element.clientWidth,
                height: element.clientHeight,
            };
            setViewport(previous =>
                previous.top === next.top && previous.left === next.left &&
                previous.width === next.width && previous.height === next.height
                    ? previous : next,
            );
        };
        const schedule = () => {
            if (frame !== null) return;
            frame = requestAnimationFrame(() => { frame = null; measure(); });
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        element.addEventListener('scroll', schedule, { passive: true });
        return () => {
            observer.disconnect();
            element.removeEventListener('scroll', schedule);
            if (frame !== null) cancelAnimationFrame(frame);
        };
    }, []);

    const hasGroups = showHeader && showGroups && columnModel.positions.some(p => p.column.group);
    const hasFilters = showHeader && showFilters;
    const groupHeight = hasGroups ? positiveSize(groupHeaderHeight, 28) : 0;
    const leafHeight = showHeader ? positiveSize(headerHeightProp, 38) : 0;
    const filtersHeight = hasFilters ? positiveSize(filterHeight, 34) : 0;
    const summaries = summary ? [{ ...summary, id: 'legacy' }] : summaryRows ?? [];
    let summaryHeight = 0;
    const summaryLayout = summaries.map(item => {
        const height = positiveSize(item.height ?? 36, 36);
        const offset = groupHeight + leafHeight + filtersHeight + summaryHeight;
        summaryHeight += height;
        return { item, height, offset };
    });
    const baseHeaderHeight = groupHeight + leafHeight + filtersHeight + summaryHeight;
    const headerRows = Number(showHeader) + Number(hasGroups) + Number(hasFilters) + summaries.length;
    // If fixed areas would cover the viewport, all rows remain reachable and virtualized in normal flow.
    const verticalSticky = stickyHeader && (!viewport.height ||
        (!requestedPins.topHeight && !requestedPins.bottomHeight && !summaryRows?.length) ||
        baseHeaderHeight + requestedPins.topHeight + requestedPins.bottomHeight + 48 <= viewport.height);
    const pinned = useMemo(() => {
        if (verticalSticky || (!requestedPins.top.length && !requestedPins.bottom.length)) return requestedPins;
        const {top,body,bottom,topHeight,bottomHeight} = requestedPins;
        return {top:[], bottom:[], topHeight:0, bottomHeight:0, body:{
            positions:[...top, ...body.positions.map(p=>({...p,start:p.start+topHeight,end:p.end+topHeight})),
                ...bottom.map(p=>({...p,start:p.start+topHeight+body.totalHeight,end:p.end+topHeight+body.totalHeight}))],
            totalHeight:topHeight+body.totalHeight+bottomHeight,
        }};
    }, [requestedPins, verticalSticky]);
    const rowModel = pinned.body;
    const headerHeight = baseHeaderHeight + pinned.topHeight;
    const fullHeight = rowModel.totalHeight + headerHeight + pinned.bottomHeight;
    const clampedTop = Math.min(Math.max(0, viewport.top), Math.max(0, fullHeight - viewport.height));
    const headerVisible = verticalSticky ? headerHeight : Math.max(0, headerHeight - clampedTop);
    const bodyHeight = Math.max(0, viewport.height - headerVisible - (verticalSticky ? pinned.bottomHeight : 0));
    const bodyTop = Math.max(0, clampedTop - (verticalSticky ? 0 : headerHeight));

    const rowWindow = getWindow(
        rowModel.positions, bodyTop, bodyHeight,
        virtualization?.rowOverscan ?? 5, virtualization?.rows !== false,
    );
    const visibleRows = rowModel.positions.slice(rowWindow.start, rowWindow.end);
    const topGap = visibleRows[0]?.start ?? 0;
    const bottomGap = rowModel.totalHeight - (visibleRows[visibleRows.length - 1]?.end ?? 0);

    const left = Math.min(Math.max(0, viewport.left), Math.max(0, columnModel.totalWidth - viewport.width));
    const middleWidth = Math.max(0, viewport.width - columnModel.leftWidth - columnModel.rightWidth);
    const columnWindow = getWindow(
        columnModel.middle, left + columnModel.leftWidth, middleWidth,
        virtualization?.columnOverscan ?? 2, virtualization?.columns !== false,
    );

    const slots = useMemo(
        () => buildSlots(columnModel, columnWindow.start, columnWindow.end),
        [columnModel, columnWindow.start, columnWindow.end],
    );

    const groups = useMemo(() => hasGroups ? buildGroupSlots(slots) : [], [slots, hasGroups]);

    useLayoutEffect(() => { onViewportChange?.(viewport); }, [onViewportChange, viewport]);

    useImperativeHandle(apiRef, () => ({
        getElement: () => wrapperRef.current,
        getViewport: () => viewport,
        getColumnLayout: () => ({ model: columnModel, minScrollableWidth }),
        scrollTo: options => wrapperRef.current?.scrollTo(options),
        scrollToSummary: (id,align='nearest')=>{
            const el=wrapperRef.current;if(!el)return;
            const fixed=summaryLayout.find(r=>r.item.id===id);
            if(fixed){if(!verticalSticky)el.scrollTo({top:scrollOffset(fixed.offset,fixed.offset+fixed.height,el.scrollTop,el.clientHeight,align)});return;}
            const row=rowModel.positions.find(p=>'kind' in p&&p.kind==='group-summary'&&p.id===id);
            if(!row)return;
            const offset=verticalSticky?0:headerHeight;
            el.scrollTo({top:scrollOffset(row.start+offset,row.end+offset,el.scrollTop,Math.max(1,el.clientHeight-(verticalSticky?headerHeight+pinned.bottomHeight:0)),align)});
        },
        scrollToRow: (id, align = 'nearest') => {
            const top = pinned.top.find(p => p.id === id), bottom = pinned.bottom.find(p => p.id === id);
            if (verticalSticky && (top || bottom)) return;
            const row = top ?? bottom ?? rowModel.positions.find(p => !('kind' in p) && p.id === id);
            const el = wrapperRef.current;
            if (!row || !el) return;
            const offset = verticalSticky ? 0 : top ? baseHeaderHeight : bottom ? headerHeight + rowModel.totalHeight : headerHeight;
            const size = Math.max(1, el.clientHeight - (verticalSticky ? headerHeight + pinned.bottomHeight : 0));
            el.scrollTo({ top: scrollOffset(row.start + offset, row.end + offset, el.scrollTop, size, align) });
        },
        scrollToColumn: (id, align = 'nearest') => {
            const column = columnModel.positions.find(p => p.column.id === id);
            const el = wrapperRef.current;
            if (!column || column.pin || !el) return;
            const size = Math.max(1, el.clientWidth - columnModel.leftWidth - columnModel.rightWidth);
            el.scrollTo({ left: scrollOffset(column.start - columnModel.leftWidth, column.end - columnModel.leftWidth, el.scrollLeft, size, align) });
        },
    }), [rowModel, columnModel, viewport, verticalSticky, headerHeight, baseHeaderHeight, pinned, summaryLayout]);

    const renderDataRow = (position: RowPosition<T>, index: number, rowPin?: { side: 'top' | 'bottom'; offset: number }) =>
        <MemoBodyRow key={typeof position.id + ':' + position.id}
            physicalIndex={index} position={position} slots={slots} toggle={toggle} prepareRow={prepareRow}
            getRowProps={getRowProps} expandOnRowClick={expandOnRowClick} expanderColumnId={expanderColumnId}
            expandLabel={expandLabel} renderExpander={renderExpander} indentSize={indentSize}
            headerRows={headerRows} columnPreview={columnPreview} rowPin={rowPin} />;

    return (
        <div
            {...containerProps}
            ref={wrapperRef}
            className={joinClasses('vt', className, containerProps?.className)}
            style={{ ...containerProps?.style, ...style }}
        >
            {!columnModel.positions.length ? (
                <div className="vt__empty">{emptyState}</div>
            ) : (
                <table
                    className={joinClasses('vt__table', verticalSticky && 'vt__table--sticky-header', tableClassName)}
                    style={{
                        width: columnModel.totalWidth,
                        '--vt-header-height': `${leafHeight}px`,
                        '--vt-group-height': `${groupHeight}px`,
                        '--vt-filter-height': `${filtersHeight}px`,
                        '--vt-summary-height': `${summaryHeight}px`,
                    } as CSSProperties}
                    aria-label={ariaLabel}
                    aria-rowcount={fullRowModel.positions.length + headerRows}
                    aria-colcount={columnModel.positions.length}
                >
                    <colgroup>
                        {slots.map(slot => <col key={slot.key} style={{ width: slot.width }} />)}
                    </colgroup>
                    {(showHeader || summaries.length > 0) && (
                        <thead>
                            {hasGroups && (
                                <tr className="vt__group-row" aria-rowindex={1}>
                                    {groups.map(group => group.gap ? (
                                        <th key={group.key} className="vt__column-gap" aria-hidden="true" />
                                    ) : (
                                        <th key={group.key} scope="colgroup" colSpan={group.count}
                                            className={joinClasses('vt__group-header', pinClass(group))}
                                            style={pinStyle(group)} aria-colindex={group.index + 1}>
                                            <div className="vt__group-value" title={group.label}>{renderColumnGroup?.(group.label) ?? group.label}</div>
                                        </th>
                                    ))}
                                </tr>
                            )}
                            {showHeader && <tr className="vt__leaf-row" aria-rowindex={1 + Number(hasGroups)}>
                                {slots.map(slot => {
                                    if (slot.kind === 'gap') return <th key={slot.key} className="vt__column-gap" aria-hidden="true" />;
                                    const position = slot.position;
                                    const column = position.column;
                                    const props = column.headerProps ?? {};
                                    return (
                                        <th
                                            {...props}
                                            key={slot.key}
                                            scope="col"
                                            className={joinClasses(
                                                'vt__header',
                                                pinClass(position),
                                                column.className,
                                                column.headerClassName,
                                                props.className,
                                                previewClass(columnPreview, column.id),
                                            )}
                                            style={{ ...props.style, ...pinStyle(position), ...previewStyle(columnPreview, column.id) }}
                                            aria-colindex={position.index + 1}
                                            colSpan={1}
                                            rowSpan={1}
                                        >
                                            <div className={`vt__content vt__content--${column.align ?? 'center'}`}>
                                                <div className="vt__value">{column.header}</div>
                                            </div>
                                            {column.headerAdornment}
                                        </th>
                                    );
                                })}
                            </tr>}
                            {hasFilters && (
                                <tr className="vt__filter-row" aria-rowindex={headerRows - summaries.length}>
                                    {slots.map(slot => {
                                        if (slot.kind === 'gap') return <th key={slot.key} className="vt__column-gap" aria-hidden="true" />;
                                        const position = slot.position;
                                        return (
                                            <th key={slot.key} data-dg-column-id={position.column.id} className={joinClasses('vt__filter', pinClass(position), previewClass(columnPreview, position.column.id))}
                                                style={{ ...pinStyle(position), ...previewStyle(columnPreview, position.column.id) }} aria-colindex={position.index + 1}>
                                                <div className="vt__filter-content">
                                                    {position.column.filterContent}
                                                </div>
                                            </th>
                                        );
                                    })}
                                </tr>
                            )}
                            {summaryLayout.map(({ item, height, offset }, i) => <tr key={item.id} className="vt__summary-row" aria-rowindex={headerRows - summaries.length + i + 1}
                                style={{ '--vt-summary-height': `${height}px`, '--vt-summary-top': `${offset}px` } as CSSProperties}>
                                {slots.map(slot => slot.kind === 'gap'
                                    ? <th key={slot.key} className="vt__column-gap" aria-hidden="true" />
                                    : <th key={slot.key} {...getSummaryCellProps?.(item.id, slot.position.column, 'overall')} data-dg-column-id={slot.position.column.id} className={joinClasses('vt__summary', getSummaryCellProps?.(item.id, slot.position.column, 'overall')?.className, pinClass(slot.position), previewClass(columnPreview, slot.position.column.id))}
                                        style={{ ...pinStyle(slot.position), ...previewStyle(columnPreview, slot.position.column.id) }} aria-colindex={slot.position.index + 1}>
                                        <div className="vt__summary-value">{item.renderCell(slot.position.column, slot.position.index)}</div>
                                    </th>)}
                            </tr>)}
                        </thead>
                    )}
                    <tbody>
                        {!rows.length && (
                            <tr>
                                <td colSpan={Math.min(1000, slots.length)} className="vt__empty-cell">
                                    <div className="vt__empty">{emptyState}</div>
                                </td>
                            </tr>
                        )}
                        {pinned.top.map((position, i) => renderDataRow(position, i,
                            verticalSticky ? { side: 'top', offset: baseHeaderHeight + position.start } : undefined))}
                        <SpacerRow height={topGap} columns={slots.length} />
                        {visibleRows.map((position, i) => 'kind' in position && position.kind === 'group-summary' ? (
                            <tr key={'subtotal:' + position.id} className="vt__group-summary-row"
                                aria-rowindex={pinned.top.length + rowWindow.start + i + headerRows + 1}
                                style={{ height: position.height, '--vt-summary-height': `${position.height}px` } as CSSProperties}>
                                {slots.map(slot => slot.kind === 'gap'
                                    ? <td key={slot.key} className="vt__column-gap" aria-hidden="true" />
                                    : <td key={slot.key} {...getSummaryCellProps?.(position.id, slot.position.column, 'group')} data-dg-column-id={slot.position.column.id}
                                        className={joinClasses('vt__group-summary', getSummaryCellProps?.(position.id, slot.position.column, 'group')?.className, pinClass(slot.position), previewClass(columnPreview, slot.position.column.id))}
                                        style={{ ...pinStyle(slot.position), ...previewStyle(columnPreview, slot.position.column.id) }} aria-colindex={slot.position.index + 1}>
                                        <div className="vt__summary-value">{renderGroupSummaryCell?.(position, slot.position.column)}</div>
                                    </td>)}
                            </tr>
                        ) : 'kind' in position ? (
                            <tr key={'group:' + position.id} className="vt__data-group"
                                aria-expanded={position.expanded} aria-rowindex={pinned.top.length + rowWindow.start + i + headerRows + 1}
                                style={{ height: position.height }}>
                                {Array.from({ length: Math.ceil(slots.length / 1000) }, (_, n) =>
                                    <td key={n} colSpan={Math.min(1000, slots.length - n * 1000)}>
                                        {n === 0 && <div style={{ position: 'sticky', left: 0, width: Math.min(viewport.width, columnModel.totalWidth), overflow: 'hidden' }}>
                                            {renderGroupRow?.(position) ?? position.label}
                                        </div>}
                                    </td>)}
                            </tr>
                        ) : (
                            renderDataRow(position, pinned.top.length + rowWindow.start + i)
                        ))}
                        <SpacerRow height={bottomGap} columns={slots.length} />
                        {pinned.bottom.map((position, i) => renderDataRow(position, pinned.top.length + rowModel.positions.length + i,
                            verticalSticky ? { side: 'bottom', offset: pinned.bottomHeight - position.end } : undefined))}
                    </tbody>
                </table>
            )}
        </div>
    );
}
