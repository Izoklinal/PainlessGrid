import type { GridValue, ColumnFilter, FilterClause } from '../gridModel.js';
import { lower, valueText } from './values.js';

const numeric = (value: GridValue): number | null => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim()) {
        const n = Number(value.trim().replace(',', '.'));
        return Number.isFinite(n) ? n : null;
    }
    return null;
};
export function activeClause(c: FilterClause) {
    return c.operator === 'empty' || c.operator === 'notEmpty' ||
        Boolean(c.value.trim() && (c.operator !== 'between' || c.second?.trim()));
}
export function activeFilter(f: ColumnFilter | undefined) {
    return f?.selectedKeys !== undefined || Boolean(f?.clauses.some(activeClause));
}
export function matchClause(value: GridValue, c: FilterClause): boolean {
    const text = lower(value), expected = lower(c.value);
    switch (c.operator) {
        case 'empty': return text === '';
        case 'notEmpty': return text !== '';
        case 'contains': return text.includes(expected);
        case 'startsWith': return text.startsWith(expected);
        case 'equals': return text === expected;
        case 'notEquals': return text !== expected;
        case 'in': return c.value.split(/[\r\n;]+/).map(x => lower(x)).filter(Boolean).includes(text);
        default: {
            const x = numeric(value), y = numeric(c.value);
            if (x === null || y === null) return false;
            if (c.operator === 'gt') return x > y;
            if (c.operator === 'gte') return x >= y;
            if (c.operator === 'lt') return x < y;
            if (c.operator === 'lte') return x <= y;
            const z = numeric(c.second);
            return z !== null && x >= Math.min(y, z) && x <= Math.max(y, z);
        }
    }
}
export function valueKey(value: GridValue): string {
    if (value == null || value === '' || (value instanceof Date && !Number.isFinite(value.getTime()))) return 'empty:';
    return (value instanceof Date ? 'date' : typeof value) + ':' + valueText(value);
}

export function compileFilter(f: ColumnFilter) {
    const keys = f.selectedKeys === undefined ? null : new Set(f.selectedKeys);
    const tests = f.clauses.filter(activeClause).map(c => {
        if (c.operator !== 'in') return (value: GridValue) => matchClause(value, c);
        const accepted = new Set(c.value.split(/[\r\n;]+/).map(x => lower(x)).filter(Boolean));
        return (value: GridValue) => accepted.has(lower(value));
    });
    return (value: GridValue) => (!keys || keys.has(valueKey(value))) &&
        (!tests.length || (f.mode === 'or' ? tests.some(test => test(value)) : tests.every(test => test(value))));
}
export function matchesFilter(value: GridValue, f: ColumnFilter) {
    return compileFilter(f)(value);
}

