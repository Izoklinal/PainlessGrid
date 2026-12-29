import type { ReactNode, HTMLAttributes, KeyboardEvent, ClipboardEvent } from 'react';
import type { VirtualColumn, VirtualTableProps, VirtualTableHandle, RowContext, RowId } from '../types.js';
import type { DataColumn, GridValue } from '../gridModel.js';
import type { EditOptions } from '../engine/edit.js';
import type { ModuleDependencies } from './registry.js';
import type { PresetAdapter, PresetCodec } from './presetContract.js';

/** Same column vocabulary as DataGrid; renderCell defaults to getValue. */
export interface ModularGridColumn<T, P = undefined> extends Omit<VirtualColumn<T, P>, 'renderCell'>, DataColumn<T>, EditOptions<T> {
    /** Immutable writer used only when EditingModule is installed. */
    setValue?: (row: T, value: GridValue) => T;
    label?: string;
    formatValue?: (value: GridValue) => ReactNode;
    renderCell?: VirtualColumn<T, P>['renderCell'];
}

export type ResolvedGridColumn<T, P> = ModularGridColumn<T, P> & Pick<VirtualColumn<T, P>, 'renderCell'>;

export interface ModuleState {
    /** Each module has its own state slot. Values are intentionally opaque to the host. */
    getState<S>(fallback: S): S;
    updateState<S>(fallback: S, update: (previous: S) => S): void;
}

export type GridMenuTarget =
    | { kind: 'table' }
    | { kind: 'header'; columnId: string }
    | { kind: 'cell'; rowId: RowId; columnId?: string }
    | { kind: 'summary'; summaryId: string; columnId?: string };

export interface ModularMenuItem {
    id: string;
    label: string;
    /** Equal group labels are combined into one submenu. */
    group?: string;
    disabled?: boolean;
    checked?: boolean;
    run: () => void | Promise<void>;
}
export interface GridSettingsTab {
    id: string;
    label: string;
    /** Lazy pure callback: return JSX containing components with hooks. */
    render: () => ReactNode;
}
export type GridTableOptions<T, P = undefined> = Pick<VirtualTableProps<T, P>,
    'rowHeight' | 'stickyHeader' | 'showHeader' | 'showGroups' | 'className'>;

export type GridPresentation<T,P> = Pick<VirtualTableProps<T,P>, 'rowLayout'|'summaryRows'|'renderGroupRow'|'renderGroupSummaryCell'|'rowPins'|'expandedIds'|'onExpandedChange'|'expanderColumnId'|'indentSize'> & {
    values: ReadonlyMap<string, ReadonlyMap<string, GridValue>>;
    selectionPositions?: NonNullable<VirtualTableProps<T,P>['rowLayout']>['positions'];
};
export type PresentedRow<T> = {kind:'data'; id:RowId; row:T} | {kind:'summary'; id:string};
export interface PresentedCells<T> {
    rows: readonly PresentedRow<T>[];
    index: ReadonlyMap<RowId, number>;
}
export interface ModuleContext<T, P = undefined> extends ModuleState {
    rows: readonly T[];
    getModuleState<S>(id: string, fallback:S): S;
    /** Unfiltered observations after row transforms. */
    sourceRows: readonly T[];
    /** Whether local filters removed rows before hierarchy reconciliation. */
    filtered?: boolean;
    /** Raw input supplied by the host. */
    inputRows: readonly T[];
    /** Effective definitions (including derived columns), before layout and UI decoration. */
    sourceColumns: readonly ResolvedGridColumn<T, P>[];
    /** Raw definitions supplied by the host. */
    inputColumns: readonly ResolvedGridColumn<T,P>[];
    hasModule(id: string): boolean;
    resizeColumn?: (id: string, width: number) => void;
    columns: readonly ResolvedGridColumn<T, P>[];
    getRowId: VirtualTableProps<T, P>['getRowId'];
}

/** View-only state is separate from the query pipeline. Shared keys are
 * namespaced by cooperating modules, never global across Grid instances. */
export interface InteractionContext<T, P = undefined> extends ModuleContext<T, P> {
    readonly presentation?: GridPresentation<T,P> | undefined;
    readonly presentedCells?: PresentedCells<T> | undefined;
    readonly rowIndex: ReadonlyMap<RowId, number>;
    getMenuItems(target: GridMenuTarget): readonly ModularMenuItem[];
    getSettingsTabs(): readonly GridSettingsTab[];
    /** Only explicit participants; called on capture/apply, not in the query pipeline. */
    getPresetParticipants?(): readonly PresetParticipant<T,P>[];
    readonly tableOptions: GridTableOptions<T,P>;
    getInteractionState<S>(key: string, fallback: S): S;
    updateInteractionState<S>(key: string, fallback: S, update: (previous: S) => S): void;
    getTable(): VirtualTableHandle | null;
    setColumnPreview(preview: VirtualTableProps<T, P>['columnPreview']): void;
}

export interface PresetParticipant<T,P=undefined> {
    id:string;
    adapter: NonNullable<GridModule<T,P>['preset']>;
    context: InteractionContext<T,P>;
}
/** Pure contributions, called during render. Return React components for interactive UI.
 * Do not call React hooks in these callbacks, mutate inputs, or update state during render. */
export interface GridModule<T, P = undefined> extends ModuleDependencies {
    readonly buildRowPresentation?: (context: ModuleContext<T,P>, options: GridTableOptions<T,P>) => GridPresentation<T,P> | undefined;
    readonly enhanceRowPresentation?: (context: ModuleContext<T,P>, options: GridTableOptions<T,P>, presentation: GridPresentation<T,P> | undefined) => GridPresentation<T,P> | undefined;
    readonly summaryCellProps?: (id:string,columnId:string,context:InteractionContext<T,P>) => HTMLAttributes<HTMLTableCellElement> | undefined;
    /** A remote row provider owns filter/sort; other modules still supply controls. */
    readonly remoteQuery?: boolean;
    /** Effective query state, including controlled and initial values. */
    readonly readQueryState?: (rawSlot: unknown) => unknown;
    readonly transformRows?: (context: ModuleContext<T, P>) => readonly T[];
    readonly deriveColumns?: (context: ModuleContext<T,P>) => readonly ResolvedGridColumn<T,P>[];
    readonly filterRows?: (context: ModuleContext<T, P>) => readonly T[];
    /** Optional hierarchy/context reconciliation after all filters, before sorting. */
    readonly completeFilteredRows?: (context: ModuleContext<T,P>) => readonly T[];
    /** Optional canonical query order after all sorters. */
    readonly orderQueriedRows?: (context: ModuleContext<T,P>) => readonly T[];
    readonly sortRows?: (context: ModuleContext<T, P>) => readonly T[];
    readonly layoutColumns?: (context: ModuleContext<T, P>) => readonly ResolvedGridColumn<T, P>[];
    readonly resizeColumn?: (context: ModuleContext<T, P>, id: string, width: number) => void;
    readonly decorateColumns?: (context: ModuleContext<T, P>) => readonly ResolvedGridColumn<T, P>[];
    readonly showFilters?: boolean;
    readonly contextMenuItems?: (context: InteractionContext<T,P>, target: GridMenuTarget) => readonly ModularMenuItem[];
    readonly preset?: PresetCodec | ((context: InteractionContext<T,P>) => PresetAdapter | undefined);
    readonly settingsTabs?: (context: InteractionContext<T,P>) => readonly GridSettingsTab[];
    readonly configureTable?: (context: InteractionContext<T,P>) => Partial<GridTableOptions<T,P>>;
    readonly renderInteractionToolbar?: (context: InteractionContext<T,P>) => ReactNode;
    readonly renderToolbar?: (context: ModuleContext<T, P>) => ReactNode;
    /** Final UI phase: must not change the logical data columns or query rows.
     * Synthetic presentation columns may be inserted (e.g. row checkboxes). */
    readonly decorateInteractionColumns?: (columns: readonly ResolvedGridColumn<T, P>[], context: InteractionContext<T, P>) => readonly ResolvedGridColumn<T, P>[];
    readonly rowProps?: (row: RowContext<T, P>, context: InteractionContext<T, P>) => HTMLAttributes<HTMLTableRowElement>;
    readonly focusable?: boolean;
    readonly onKeyDown?: (event: KeyboardEvent<HTMLDivElement>, context: InteractionContext<T, P>) => void;
    readonly onPaste?: (event: ClipboardEvent<HTMLDivElement>, context: InteractionContext<T, P>) => void;
    readonly onCopy?: (event: ClipboardEvent<HTMLDivElement>, context: InteractionContext<T, P>) => void;
    readonly renderInteraction?: (context: InteractionContext<T, P>) => ReactNode;
    readonly renderInteractionStatus?: (context: InteractionContext<T, P>) => ReactNode;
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
