import type { EditOptions, EditReason, GridEdit } from './engine/edit.js';
import type { ReactNode, Ref } from 'react';
import type { RowId } from './model.js';
import type { VirtualColumn, VirtualTableProps, VirtualTableHandle, TableViewport } from './types.js';
import type { GridState, GridValue, DataColumn, Selection, TotalScope } from './gridModel.js';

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

export interface DataGridHandle extends VirtualTableHandle {
    autoSizeColumns: (ids?: readonly string[], sampleSize?: number) => void;
    setGroupBy: (ids: readonly string[]) => void;
    expandAllGroups: (expand?: boolean) => void;
    clearSelection: () => void;
    copySelection: () => Promise<void>;
    openSettings: (columnId?: string) => void;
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
    'columns' | 'showGroups' | 'showFilters' | 'apiRef' | 'summary' | 'columnPreview' | 'rowLayout' | 'renderGroupRow' | 'renderColumnGroup'
> {
    columns: readonly GridColumn<T, P>[];
    /** Manual mode expects the owner to supply prefiltered, sorted rows. */
    queryMode?: 'client' | 'manual';
    state?: GridState;
    defaultState?: Partial<GridState>;
    onStateChange?: (state: GridState) => void;
    storageKey?: string;
    gridRef?: Ref<DataGridHandle>;
    /** Outer wrapper. className/style still belong to the virtual scroll viewport. */
    gridClassName?: string;
    /** Deprecated: the built-in toolbar was removed; context menu is always available. */
    showToolbar?: boolean;
    /** A dedicated pinned column is used whenever getChildren is supplied. */
    showExpanderColumn?: boolean;
    /** Aggregate only matching root rows by default, not their subtotals. */
    totalScope?: TotalScope;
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
