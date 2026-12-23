import type { ReactNode } from 'react';
import type { VirtualColumn, VirtualTableProps } from '../types.js';
import type { DataColumn } from '../gridModel.js';

/** Same column vocabulary as DataGrid; renderCell defaults to getValue. */
export interface ModularGridColumn<T, P = undefined> extends Omit<VirtualColumn<T, P>, 'renderCell'>, DataColumn<T> {
    label?: string;
    renderCell?: VirtualColumn<T, P>['renderCell'];
}

export type ResolvedGridColumn<T, P> = ModularGridColumn<T, P> & Pick<VirtualColumn<T, P>, 'renderCell'>;

export interface ModuleState {
    /** Each module has its own state slot. Values are intentionally opaque to the host. */
    getState<S>(fallback: S): S;
    updateState<S>(fallback: S, update: (previous: S) => S): void;
}

export interface ModuleContext<T, P = undefined> extends ModuleState {
    rows: readonly T[];
    sourceRows: readonly T[];
    columns: readonly ResolvedGridColumn<T, P>[];
    getRowId: VirtualTableProps<T, P>['getRowId'];
}

/** Pure contributions, called during render. Return React components for interactive UI.
 * Do not call React hooks in these callbacks, mutate inputs, or update state during render. */
export interface GridModule<T, P = undefined> {
    readonly id: string;
    readonly requires?: readonly string[];
    readonly filterRows?: (context: ModuleContext<T, P>) => readonly T[];
    readonly sortRows?: (context: ModuleContext<T, P>) => readonly T[];
    readonly decorateColumns?: (context: ModuleContext<T, P>) => readonly ResolvedGridColumn<T, P>[];
    readonly showFilters?: boolean;
    readonly renderToolbar?: (context: ModuleContext<T, P>) => ReactNode;
    readonly renderStatus?: (context: ModuleContext<T, P>) => ReactNode;
}

export interface GridProps<T, P = undefined> extends Pick<VirtualTableProps<T, P>,
    'rows' | 'getRowId' | 'rowHeight' | 'headerHeight' | 'filterHeight' | 'stickyHeader' | 'showHeader' |
    'showGroups' | 'groupHeaderHeight' | 'className' | 'style' | 'tableClassName' | 'ariaLabel' |
    'prepareRow' | 'getRowProps' | 'emptyState' | 'apiRef' | 'onViewportChange' | 'containerProps' |
    'virtualization' | 'minScrollableWidth'> {
    columns: readonly ModularGridColumn<T, P>[];
    modules?: readonly GridModule<NoInfer<T>, NoInfer<P>>[];
    gridClassName?: string;
}
