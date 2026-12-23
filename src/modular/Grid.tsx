import { Fragment, useMemo, useState } from 'react';
import { VirtualTable } from '../VirtualTable.js';
import { valueText } from '../engine/values.js';
import { resolveModules } from './registry.js';
import type { GridModule, GridProps, ModuleContext, ResolvedGridColumn } from './types.js';
import './Grid.css';

const EMPTY_MODULES: readonly never[] = [];

/** Lightweight flat grid. All feature code is supplied by the caller. */
export function Grid<T, P = undefined>({
    rows, columns, modules = EMPTY_MODULES, gridClassName, getRowId, ...tableProps
}: GridProps<T, P>) {
    const resolved = useMemo(() => resolveModules(modules), [modules]);
    const [states, setStates] = useState<ReadonlyMap<string, unknown>>(() => new Map());
    const baseColumns = useMemo(() => columns.map((column): ResolvedGridColumn<T, P> => ({
        ...column,
        label: column.label ?? (typeof column.header === 'string' ? column.header : column.id),
        renderCell: column.renderCell ?? (({ row }) => valueText(column.getValue?.(row))),
    })), [columns]);

    const view = useMemo(() => {
        let viewRows = rows;
        let viewColumns: readonly ResolvedGridColumn<T, P>[] = baseColumns;
        function context(module: GridModule<T, P>): ModuleContext<T, P> {
            return {
                rows: viewRows, sourceRows: rows, columns: viewColumns, getRowId,
                getState: <S,>(fallback: S): S => states.has(module.id) ? states.get(module.id) as S : fallback,
                updateState: <S,>(fallback: S, update: (previous: S) => S) => {
                    setStates(previous => {
                        const current = previous.has(module.id) ? previous.get(module.id) as S : fallback;
                        const next = update(current);
                        if (Object.is(current, next)) return previous;
                        return new Map(previous).set(module.id, next);
                    });
                },
            };
        }
        // Phases are explicit: all filtering precedes all sorting, regardless of registration order.
        for (const module of resolved) if (module.filterRows) viewRows = module.filterRows(context(module));
        for (const module of resolved) if (module.sortRows) viewRows = module.sortRows(context(module));
        for (const module of resolved) if (module.decorateColumns) viewColumns = module.decorateColumns(context(module));
        return { rows: viewRows, columns: viewColumns, context };
    }, [rows, baseColumns, resolved, states, getRowId]);

    const toolbar = resolved.filter(module => module.renderToolbar);
    const status = resolved.filter(module => module.renderStatus);
    return <div className={['pg', gridClassName].filter(Boolean).join(' ')}>
        {toolbar.length > 0 && <div className="pg__toolbar">
            {toolbar.map(module => <Fragment key={module.id}>{module.renderToolbar!(view.context(module))}</Fragment>)}
        </div>}
        <VirtualTable {...tableProps} rows={view.rows} columns={view.columns} getRowId={getRowId}
            rowHeight={tableProps.rowHeight ?? 32}
            showFilters={resolved.some(module => module.showFilters)} />
        {status.length > 0 && <div className="pg__status" role="status">
            {status.map(module => <Fragment key={module.id}>{module.renderStatus!(view.context(module))}</Fragment>)}
        </div>}
    </div>;
}
