import type { GridValue, DataColumn, SortRule } from '../gridModel.js';
import { valueText } from './values.js';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function compareGridValues(a: GridValue, b: GridValue, direction: SortRule['direction']) {
    const emptyA = a === null || a === undefined || a === '';
    const emptyB = b === null || b === undefined || b === '';
    if (emptyA || emptyB) return Number(emptyA) - Number(emptyB);
    const result = typeof a === 'number' && typeof b === 'number' ? a - b
        : a instanceof Date && b instanceof Date ? a.getTime() - b.getTime()
        : collator.compare(valueText(a), valueText(b));
    return direction === 'asc' ? result : -result;
}

/** Shared stable sorter with one raw-value evaluation per row and criterion. */
export function createGridSorter<T>(rules: readonly { column: DataColumn<T>; direction: SortRule['direction'] }[]) {
    const sortKeys = new Map<T, GridValue[]>();
    const keys = (row: T) => {
        if (sortKeys.has(row)) return sortKeys.get(row)!;
        const values = rules.map(({ column }) => column.getValue!(row));
        sortKeys.set(row, values);
        return values;
    };
    return (items: readonly T[]): readonly T[] => rules.length ? [...items].sort((a, b) => {
        const av = keys(a), bv = keys(b);
        for (let i = 0; i < rules.length; i++) {
            const result = compareGridValues(av[i], bv[i], rules[i].direction);
            if (result) return result;
        }
        return 0;
    }) : items;
}

