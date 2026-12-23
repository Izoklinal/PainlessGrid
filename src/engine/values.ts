import type { GridValue } from '../gridModel.js';

export const valueText = (value: GridValue): string => {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
    return String(value);
};
export const lower = (value: GridValue) => valueText(value).toLocaleLowerCase().trim();
