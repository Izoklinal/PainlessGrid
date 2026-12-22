import type { EditOptions, EditReason, GridEdit } from './engine/edit.js';
import type { ReactNode, Ref } from 'react';
import type { RowId, RowPinSide } from './model.js';
import type { VirtualColumn, VirtualTableProps, VirtualTableHandle, TableViewport } from './types.js';
import type { GridState, GridValue, FormulaDefinition, DataColumn, Selection, TotalScope } from './gridModel.js';

export interface GridColumn<T, P = undefined> extends VirtualColumn<T, P>, DataColumn<T>, EditOptions<T> {
    /** Label for settings, clipboard/export header; useful with JSX headers. */
    label?: string;
}

export interface GridContext<T, P> {
    row: T;
    rowId: RowId;
    column: GridColumn<T, P>;
    value: GridValue;
    copyCell: () => void;
    copySelection: () => void;
    openSettings: () => void;
}

export interface GridMenuItem {
    id: string;
    label: ReactNode;
    disabled?: boolean;
    /** Optional section title for custom menu actions. */
    group?: string;
    checked?: boolean;
    keepOpen?: boolean;
    onSelect: () => void | Promise<void>;
}

/** Project-owned settings tab. IDs must be unique and must not overlap built-in tabs. */
export interface GridSettingsTab {
    id: string;
    label: string;
    icon?: ReactNode;
    content: ReactNode;
    /** Actions in the fixed dialog footer, instead of the built-in reset/export actions. */
    footer?: ReactNode;
}

/** Owner-supplied summary nodes; read-only; raw values enable selection statistics, copy and charts. */
export interface GridSummaryRow {
    id: string;
    label: string;
    height?: number;
    renderCell: (columnId: string) => ReactNode;
    getValue?: (columnId: string) => GridValue;
    children?: readonly GridSummaryRow[];
}
export interface GridSummaryContext<T> {
    /** Retained roots, including parents retained by matching children. */
    roots: readonly T[];
    /** Matching rows in the configured totalScope, independent of expansion. */
    getRows: () => readonly T[];
}

export interface DataGridHandle extends VirtualTableHandle {
    autoSizeColumns: (ids?: readonly string[], sampleSize?: number) => void;
    setGroupBy: (ids: readonly string[]) => void;
    expandAllGroups: (expand?: boolean) => void;
    setAllGroupTotals: (enabled: boolean) => void;
    clearSelection: () => void;
    pinRow: (id: RowId, side: RowPinSide | null) => void;
    clearRowPins: () => void;
    copySelection: () => Promise<void>;
    openSettings: (columnId?: string) => void;
    openSettingsTab: (tabId: string) => void;
    closeSettings: () => void;
    exportFiltered: () => Promise<void>;
    getState: () => GridState;
}

export interface GridExport<T, P> {
    rows: Iterable<T>;
    columns: readonly GridColumn<T, P>[];
    filename: string;
}

export interface DataGridProps<T, P = undefined> extends Omit<
    VirtualTableProps<T, P>,
    'columns' | 'showGroups' | 'showFilters' | 'apiRef' | 'summary' | 'summaryRows' | 'rowPins' | 'columnPreview' | 'rowLayout' | 'renderGroupRow' | 'renderGroupSummaryCell' | 'getSummaryCellProps' | 'renderColumnGroup'
> {
    columns: readonly GridColumn<T, P>[];
    /** Manual mode expects the owner to supply prefiltered, sorted rows. */
    queryMode?: 'client' | 'manual';
    state?: GridState;
    defaultState?: Partial<GridState>;
    onStateChange?: (state: GridState) => void;
    storageKey?: string;
    gridRef?: Ref<DataGridHandle>;
    /** Optional application-specific tabs, displayed before the standard grid tabs. */
    settingsTabs?: readonly GridSettingsTab[];
    settingsDefaultTab?: string;
    /** Opt-in compact settings button in the status bar. */
    showSettingsButton?: boolean;
    /** Optional portal host for scoped themes. Defaults to document.body. */
    settingsPortalTarget?: () => HTMLElement | null;
    /** Outer wrapper. className/style still belong to the virtual scroll viewport. */
    gridClassName?: string;
    /** Deprecated: the built-in toolbar was removed; context menu is always available. */
    showToolbar?: boolean;
    /** A dedicated pinned column is used whenever getChildren is supplied. */
    showExpanderColumn?: boolean;
    /** Aggregate only matching root rows by default, not their subtotals. */
    totalScope?: TotalScope;
    /** Override the standard totals row with a tree of owner-provided summaries. */
    getSummaryRows?: (context: GridSummaryContext<T>) => readonly GridSummaryRow[];
    /** Custom subtotal for each row group. Context contains only that group's filtered roots.
     * May be called while totals are hidden for sorting, using the first summary node's raw getValue. */
    getGroupSummaryRows?: (context: GridSummaryContext<T> & { group: { id: string; label: string; columnId: string; depth: number } }) => readonly GridSummaryRow[];
    /** Owner-provided published formulas, separate from personal grid state and presets. */
    managedFormulas?: readonly FormulaDefinition[] | undefined;
    selectable?: boolean;
    sortChildren?: boolean;
    exportFilename?: string;
    /** Optional override for project-specific or server/worker exporters. */
    onExport?: (exportData: GridExport<T, P>) => void | Promise<void>;
    getContextMenuItems?: (context: GridContext<T, P>) => readonly GridMenuItem[];
    /** Atomic owner-managed edits. Resolve after committing the updated rows or reject to signal an error. */
    onEdit?: (edits: readonly GridEdit[], reason: EditReason) => void | Promise<void>;
    onSelectionChange?: (selection: Selection | null) => void;
    onViewportChange?: (viewport: TableViewport) => void;
}
