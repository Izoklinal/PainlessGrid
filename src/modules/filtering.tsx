import type { ModuleContext, ResolvedGridColumn } from '../modular/types.js';
import { compileFilter } from '../engine/filtering.js';
import './filtering.css';

type FilterState = ReadonlyMap<string, string>;
const EMPTY: FilterState = new Map();

export const FilteringModule = Object.freeze({
    id: 'filtering',
    showFilters: true,
    filterRows<T, P>(ctx: ModuleContext<T, P>): readonly T[] {
        const values = ctx.getState(EMPTY);
        const tests = ctx.columns.flatMap(column => {
            const value = values.get(column.id);
            return value?.trim() && column.getValue && column.filterable !== false
                ? [{ getValue: column.getValue, test: compileFilter({ mode: 'and', clauses: [{ operator: 'contains', value }] }) }]
                : [];
        });
        return tests.length ? ctx.rows.filter(row => tests.every(({ getValue, test }) => test(getValue(row)))) : ctx.rows;
    },
    decorateColumns<T, P>(ctx: ModuleContext<T, P>): readonly ResolvedGridColumn<T, P>[] {
        const values = ctx.getState(EMPTY);
        return ctx.columns.map(column => {
            if (!column.getValue || column.filterable === false) return column;
            return {
                ...column,
                filterContent: <input className="pg__filter" type="text" aria-label={'Фильтр: ' + column.label}
                    value={values.get(column.id) ?? ''}
                    onChange={event => {
                        const text = event.target.value;
                        ctx.updateState(EMPTY, previous => {
                            const next = new Map(previous);
                            if (text) next.set(column.id, text); else next.delete(column.id);
                            return next;
                        });
                    }} />,
            };
        });
    },
});
