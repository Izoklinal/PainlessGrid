import type { ModuleContext, ResolvedGridColumn } from '../modular/types.js';
import { createGridSorter } from '../engine/sorting.js';
import type { SortRule } from '../gridModel.js';
import './sorting.css';

const EMPTY: readonly SortRule[] = [];

export function toggleSort(rules: readonly SortRule[], id: string, multiple: boolean): readonly SortRule[] {
    const current = rules.find(rule => rule.columnId === id);
    const direction = !current ? 'asc' : current.direction === 'asc' ? 'desc' : null;
    if (!multiple) return direction ? [{ columnId: id, direction }] : [];
    if (!current) return [...rules, { columnId: id, direction: 'asc' }];
    return direction ? rules.map(rule => rule === current ? { columnId: id, direction } : rule) : rules.filter(rule => rule !== current);
}

export function SortingModuleRows<T, P>({ rows, columns, getState }: ModuleContext<T, P>): readonly T[] {
    const rules = getState(EMPTY).flatMap(rule => {
        const column = columns.find(c => c.id === rule.columnId);
        return column?.getValue && column.sortable !== false ? [{ column, direction: rule.direction }] : [];
    });
    return createGridSorter(rules)(rows);
}

export const SortingModule = Object.freeze({
    id: 'sorting',
    sortRows: SortingModuleRows,
    decorateColumns<T, P>(ctx: ModuleContext<T, P>): readonly ResolvedGridColumn<T, P>[] {
        const rules = ctx.getState(EMPTY);
        return ctx.columns.map(column => {
            if (!column.getValue || column.sortable === false) return column;
            const index = rules.findIndex(rule => rule.columnId === column.id);
            const current = rules[index];
            return {
                ...column,
                headerProps: {
                    ...column.headerProps,
                    'aria-sort': index === 0 ? (current.direction === 'asc' ? 'ascending' : 'descending') : undefined,
                },
                header: <button type="button" className="pg__sort" title="Сортировка; Shift — добавить столбец"
                    aria-label={'Сортировка: ' + column.label}
                    onClick={event => ctx.updateState(EMPTY, previous => toggleSort(previous, column.id, event.shiftKey))}>
                    <span>{column.header}</span>
                    {current && <span className="pg__sort-indicator">{current.direction === 'asc' ? '↑' : '↓'}{rules.length > 1 ? index + 1 : ''}</span>}
                </button>,
            };
        });
    },
});
