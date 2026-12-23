import type {
    CSSProperties,
    ReactNode,
    Ref,
    HTMLAttributes,
    TdHTMLAttributes,
    ThHTMLAttributes,
} from 'react';
import type { LayoutColumn, RowId, RowPosition, RowPins } from './model.js';

export type { RowId, PinSide } from './model.js';

export interface RowContext<T, P = undefined> extends RowPosition<T> {
    /** Calculated only for mounted rows; reused until row/prepareRow changes. */
    prepared: P | undefined;
    toggleExpanded: () => void;
}

export interface CellContext<T, P = undefined> extends RowContext<T, P> {
    column: VirtualColumn<T, P>;
    columnIndex: number;
}

export interface VirtualColumn<T, P = undefined> extends LayoutColumn {
    header: ReactNode;
    group?: string;
    /** Category for settings UI; does not merge visual headers. */
    category?: string;
    filterContent?: ReactNode;
    /** Overlay outside the clipped header content, e.g. a resize handle. */
    headerAdornment?: ReactNode;
    renderCell: (context: CellContext<T, P>) => ReactNode;
    align?: 'left' | 'center' | 'right';
    className?: string;
    headerClassName?: string;
    cellProps?: (context: CellContext<T, P>) => TdHTMLAttributes<HTMLTableCellElement>;
    headerProps?: ThHTMLAttributes<HTMLTableCellElement>;
}

export interface VirtualizationOptions {
    rows?: boolean;
    columns?: boolean;
    /** Number of extra rows/columns on either side, not pixels. */
    rowOverscan?: number;
    columnOverscan?: number;
}

export interface TableViewport {
    top: number;
    left: number;
    width: number;
    height: number;
}
export type ScrollAlignment = 'start' | 'center' | 'end' | 'nearest';
export interface VirtualTableHandle {
    getElement: () => HTMLDivElement | null;
    getViewport: () => TableViewport;
    /** Actual effective layout, including synthetic columns and responsive unpinning. */
    getColumnLayout?: () => { model: ReturnType<typeof import('./model.js').buildColumnModel<LayoutColumn>>; minScrollableWidth: number };
    scrollTo: (options: ScrollToOptions) => void;
    scrollToSummary?: (id:string,align?:ScrollAlignment)=>void;
    scrollToRow: (id: RowId, align?: ScrollAlignment) => void;
    scrollToColumn: (id: string, align?: ScrollAlignment) => void;
}

export interface VirtualSummaryRow<T, P = undefined> {
    id: string;
    height?: number;
    renderCell: (column: VirtualColumn<T, P>, index: number) => ReactNode;
}

export interface VirtualTableProps<T, P = undefined> {
    /** Optional precomputed layout to share virtual geometry with selection. */
    rowPins?: RowPins | undefined;
    /** Fixed summary rows in visual order; ignored when the legacy summary is supplied. */
    summaryRows?: readonly VirtualSummaryRow<T,P>[] | undefined;
    rowLayout?: import('./model.js').RowLayout<T>;
    getSummaryCellProps?: ((id: string, column: VirtualColumn<T,P>, kind: 'overall' | 'group') => HTMLAttributes<HTMLTableCellElement>) | undefined;
    renderGroupSummaryCell?: (summary: import('./model.js').GroupSummaryPosition, column: VirtualColumn<T,P>) => ReactNode;
    renderGroupRow?: (group: import('./model.js').GroupPosition) => ReactNode;
    renderColumnGroup?: (label: string) => ReactNode;
    rows: readonly T[];
    columns: readonly VirtualColumn<T, P>[];
    getRowId: (row: T) => RowId;
    getChildren?: (row: T) => readonly T[] | undefined;
    canExpand?: (row: T) => boolean;
    rowHeight?: number | ((row: T, depth: number) => number);
    headerHeight?: number;
    stickyHeader?: boolean;
    showHeader?: boolean;
    showGroups?: boolean;
    showFilters?: boolean;
    groupHeaderHeight?: number;
    filterHeight?: number;
    /** Sticky summary between header and body, excluded from row virtualization. */
    /** Temporary visual reorder; does not change virtual geometry or logical indexes. */
    columnPreview?: { offsets: ReadonlyMap<string, number>; sourceId: string; hideSource: boolean } | undefined;
    summary?: { height?: number; renderCell: (column: VirtualColumn<T, P>, index: number) => ReactNode } | undefined;
    apiRef?: Ref<VirtualTableHandle>;
    onViewportChange?: (viewport: TableViewport) => void;
    containerProps?: HTMLAttributes<HTMLDivElement>;
    virtualization?: VirtualizationOptions;
    /** 0 disables automatic unpinning on narrow viewports. */
    minScrollableWidth?: number;

    expandedIds?: ReadonlySet<RowId>;
    defaultExpandedIds?: ReadonlySet<RowId>;
    onExpandedChange?: (expanded: ReadonlySet<RowId>) => void;
    expandOnRowClick?: boolean;
    expanderColumnId?: string;
    expandLabel?: (context: RowContext<T, P>) => string;
    renderExpander?: (context: RowContext<T, P>) => ReactNode;
    indentSize?: number;

    prepareRow?: (row: T) => P;
    getRowProps?: (context: RowContext<T, P>) => HTMLAttributes<HTMLTableRowElement>;
    emptyState?: ReactNode;
    className?: string;
    style?: CSSProperties;
    tableClassName?: string;
    ariaLabel?: string;
}
