import { Fragment, useCallback, useMemo, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { VirtualTable } from '../VirtualTable.js';
import { valueText } from '../engine/values.js';
import { collectContributions } from './contributions.js';
import { resolveModules } from './registry.js';
import type { GridModule, GridProps, InteractionContext, ModuleContext, ResolvedGridColumn, GridPresentation, PresentedCells, PresentedRow } from './types.js';
import type { VirtualTableHandle, RowId, RowContext, VirtualTableProps } from '../types.js';
import './Grid.css';

const EMPTY_MODULES: readonly never[] = [];
function readSlot<S>(slots:ReadonlyMap<string,unknown>,key:string,fallback:S):S {
    return slots.has(key)?slots.get(key) as S:fallback;
}
function updateSlot<S>(slots:ReadonlyMap<string,unknown>,key:string,fallback:S,update:(value:S)=>S){
    const current=readSlot(slots,key,fallback),next=update(current);
    return Object.is(current,next)?slots:new Map(slots).set(key,next);
}

/** Lightweight flat grid. All feature code is supplied by the caller. */
export function Grid<T, P = undefined>({
    rows, columns, modules = EMPTY_MODULES, gridClassName, getRowId, apiRef, containerProps, getRowProps, ...tableProps
}: GridProps<T, P>) {
    const resolved = useMemo(() => resolveModules(modules), [modules]);
    const [states, setStates] = useState<ReadonlyMap<string, unknown>>(() => new Map());
    const [interaction, setInteraction] = useState<ReadonlyMap<string, unknown>>(() => new Map());
    const [preview, setColumnPreview] = useState<VirtualTableProps<T, P>['columnPreview']>();
    const table = useRef<VirtualTableHandle | null>(null);
    const bindTable = useCallback((handle: VirtualTableHandle | null) => {
        table.current = handle;
        if (typeof apiRef === 'function') return apiRef(handle);
        if (apiRef) (apiRef as MutableRefObject<VirtualTableHandle | null>).current = handle;
    }, [apiRef]);
    const baseColumns = useMemo(() => columns.map((column): ResolvedGridColumn<T, P> => ({
        ...column,
        label: column.label ?? (typeof column.header === 'string' ? column.header : column.id),
        renderCell: column.renderCell ?? (({ row }) => valueText(column.getValue?.(row))),
    })), [columns]);

    const view = useMemo(() => {
        let viewRows = rows, sourceRows = rows, filtered=false;
        let viewColumns = baseColumns as readonly ResolvedGridColumn<T,P>[], sourceColumns = viewColumns;
        const resizeOwner = resolved.find(m => m.resizeColumn);
        function context(module: GridModule<T, P>): ModuleContext<T, P> {
            return {
                rows: viewRows, sourceRows, filtered, inputRows: rows, sourceColumns, inputColumns: baseColumns, columns: viewColumns, getRowId,
                getModuleState: <S,>(id:string,fallback:S):S => {
                    const owner=resolved.find(m=>m.id===id);
                    return owner ? (owner.readQueryState?.(states.get(id)) ?? readSlot(states,id,fallback)) as S : fallback;
                },
                hasModule: id => resolved.some(m=>m.id===id),
                ...(resizeOwner ? { resizeColumn: (id: string, width: number) => resizeOwner.resizeColumn!(context(resizeOwner), id, width) } : {}),
                getState: <S,>(fallback: S): S => readSlot(states,module.id,fallback),
                updateState: <S,>(fallback: S, update: (previous: S) => S) => {
                    setStates(previous => updateSlot(previous,module.id,fallback,update));
                },
            };
        }
        for (const module of resolved) if (module.transformRows) viewRows = module.transformRows(context(module));
        sourceRows = viewRows;
        for (const module of resolved) if (module.deriveColumns) viewColumns = module.deriveColumns(context(module));
        sourceColumns = viewColumns;
        if (!resolved.find(m=>m.remoteQuery)) {
            for(const m of resolved) if(m.filterRows) viewRows=m.filterRows(context(m));
            filtered=viewRows.length<sourceRows.length;
            for(const m of resolved) if(m.completeFilteredRows) viewRows=m.completeFilteredRows(context(m));
            for(const m of resolved) if(m.sortRows) viewRows=m.sortRows(context(m));
            for(const m of resolved) if(m.orderQueriedRows) viewRows=m.orderQueriedRows(context(m));
        }
        for(const m of resolved)if(m.layoutColumns)viewColumns=m.layoutColumns(context(m));
        for(const m of resolved)if(m.decorateColumns)viewColumns=m.decorateColumns(context(m));
        return { rows: viewRows, columns: viewColumns, context };
    }, [rows, baseColumns, resolved, states, getRowId]);

    const interactive = resolved.some(m => m.decorateInteractionColumns || m.rowProps || m.onKeyDown || m.onCopy || m.onPaste || m.renderInteraction || m.renderInteractionStatus || m.renderInteractionToolbar);
    const rowIndex = useMemo(() => {
        const index = new Map<RowId, number>();
        if (interactive) view.rows.forEach((row, i) => index.set(getRowId(row), i));
        return index;
    }, [interactive, view.rows, getRowId]);
    const collect = <V extends { id: string },>(provider: (module: GridModule<T,P>) => readonly V[] | undefined): V[] =>
        collectContributions(resolved,provider);
    let presentation: GridPresentation<T,P> | undefined;
    let presentedCells: PresentedCells<T> | undefined;
    const interactionContext = (module: GridModule<T, P>): InteractionContext<T, P> => ({
        ...view.context(module), rowIndex, presentation, presentedCells,
        getMenuItems: target => collect(m => m.contextMenuItems?.(interactionContext(m), target)),
        getSettingsTabs: () => collect(m => m.settingsTabs?.(interactionContext(m))),
        getPresetParticipants: () => resolved.flatMap(m => m.preset ? [{id:m.id,adapter:m.preset,context:interactionContext(m)}] : []),
        tableOptions: tableProps,
        getTable: () => table.current, setColumnPreview,
        getInteractionState: <S,>(key: string, fallback: S): S => readSlot(interaction,key,fallback),
        updateInteractionState: <S,>(key: string, fallback: S, update: (previous: S) => S) => {
            setInteraction(previous => updateSlot(previous,key,fallback,update));
        },
    });
    let configured = tableProps;
    for (const module of resolved) if (module.configureTable) configured = { ...configured, ...module.configureTable(interactionContext(module)) };
    presentation = useMemo(() => {
        const owners=resolved.filter(m=>m.buildRowPresentation);
        if(owners.length>1)throw new Error('PainlessGrid: multiple row presentation modules');
        let result=owners[0]?.buildRowPresentation?.(view.context(owners[0]), configured);
        for(const m of resolved)if(m.enhanceRowPresentation)result=m.enhanceRowPresentation(view.context(m),configured,result);
        return result;
    },[resolved,view,configured.rowHeight,configured.showHeader]);
    const summaryModules=resolved.filter(m=>m.summaryCellProps);
    const hasSummarySelection=summaryModules.length>0;
    presentedCells = useMemo(() => {
        if(!presentation || (!hasSummarySelection&&!presentation.selectionPositions))return undefined;
        const cells: PresentedRow<T>[] = (presentation.summaryRows??[]).map(r=>({kind:'summary',id:r.id}));
        if(presentation.rowLayout){
            for(const r of presentation.selectionPositions??presentation.rowLayout.positions){
                if(!('kind' in r))cells.push({kind:'data',id:r.id,row:r.row});
                else if(r.kind==='group-summary')cells.push({kind:'summary',id:r.id});
            }
        }else for(const row of view.rows)cells.push({kind:'data',id:getRowId(row),row});
        return {rows:cells,index:new Map(cells.map((r,i)=>[JSON.stringify([r.kind,r.id]),i]))};
    },[presentation,hasSummarySelection,view.rows,getRowId]);
    let display = view.columns;
    for (const module of resolved) if (module.decorateInteractionColumns) display = module.decorateInteractionColumns(display, interactionContext(module));
    if(presentation?.expanderColumnId)display=[...display].sort((a,b)=>Number(b.id===presentation?.expanderColumnId)-Number(a.id===presentation?.expanderColumnId));
    const rowModules = resolved.filter(m => m.rowProps);
    const rowProps = rowModules.length ? (row: RowContext<T, P>) => {
        let props = getRowProps?.(row) ?? {};
        for (const module of rowModules) {
            const next = module.rowProps!(row, interactionContext(module));
            props = { ...props, ...next, className: [props.className, next.className].filter(Boolean).join(' '),
                style: { ...props.style, ...next.style } };
        }
        return props;
    } : getRowProps;
    const toolbar = useMemo(() => resolved.flatMap(module => {
        const node = module.renderToolbar?.(view.context(module));
        return node == null || node === false ? [] : [<Fragment key={module.id}>{node}</Fragment>];
    }), [resolved, view]);
    const interactionToolbar = resolved.flatMap(module => {
        const node = module.renderInteractionToolbar?.(interactionContext(module));
        return node == null || node === false ? [] : [<Fragment key={module.id}>{node}</Fragment>];
    });

    const staticStatus = useMemo(() => resolved.map(m=>m.renderStatus?.(view.context(m))), [resolved, view]);
    const status = resolved.some(m=>m.renderStatus||m.renderInteractionStatus);
    const focusable = resolved.some(m => m.focusable);
    return <div className={['pg', gridClassName].filter(Boolean).join(' ')}>
        {(toolbar.length > 0 || interactionToolbar.length > 0) && <div className="pg__toolbar">
            {toolbar}{interactionToolbar}
        </div>}
        <VirtualTable {...configured} {...presentation} getSummaryCellProps={presentation ? (id,column)=>{
            const props=summaryModules.flatMap(m=>{const p=m.summaryCellProps?.(id,column.id,interactionContext(m));return p?[p]:[];});
            return {...Object.assign({},...props), 'data-pg-summary-id':id};
        } : undefined} rows={view.rows} columns={display} getRowId={getRowId}
            {...(rowProps ? { getRowProps: rowProps } : {})} apiRef={bindTable}
            columnPreview={preview}
            containerProps={!interactive ? containerProps ?? {} : {
                ...containerProps,
                ...(focusable ? { tabIndex: containerProps?.tabIndex ?? 0 } : {}),
                onKeyDown: event => {
                    containerProps?.onKeyDown?.(event);
                    for (const m of resolved) if (!event.defaultPrevented) m.onKeyDown?.(event, interactionContext(m));
                },
                onPaste: event => {
                    containerProps?.onPaste?.(event);
                    for (const m of resolved) if (!event.defaultPrevented) m.onPaste?.(event, interactionContext(m));
                },
                onCopy: event => {
                    containerProps?.onCopy?.(event);
                    for (const m of resolved) if (!event.defaultPrevented) m.onCopy?.(event, interactionContext(m));
                },
            }}
            rowHeight={configured.rowHeight ?? 32}
            showFilters={resolved.some(module => module.showFilters)} />
        {resolved.map(module => module.renderInteraction && <Fragment key={module.id}>{module.renderInteraction(interactionContext(module))}</Fragment>)}
        {status && <div className="pg__status" role="status">
            {resolved.map((m,i) => <Fragment key={m.id}>{staticStatus[i]}{m.renderInteractionStatus?.(interactionContext(m))}</Fragment>)}
        </div>}
    </div>;
}
