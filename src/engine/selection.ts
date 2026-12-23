import type { DataColumn, GridValue } from '../gridModel.js';
import type { RowId } from '../model.js';
import { valueText } from './values.js';

export interface CellCoordinate { row: number; column: number }
export interface Selection { anchor: CellCoordinate; focus: CellCoordinate }
export function bounds(selection: Selection) {
    return {
        r0: Math.min(selection.anchor.row, selection.focus.row),
        r1: Math.max(selection.anchor.row, selection.focus.row),
        c0: Math.min(selection.anchor.column, selection.focus.column),
        c1: Math.max(selection.anchor.column, selection.focus.column),
    };
}
export function containsCell(selection: Selection | null, row: number, column: number) {
    if (!selection) return false;
    const b = bounds(selection);
    return row >= b.r0 && row <= b.r1 && column >= b.c0 && column <= b.c1;
}
export function selectionStats<T>(rows: readonly T[], columns: readonly DataColumn<T>[], selection: Selection | null) {
    let count = 0, nonEmpty = 0, numbers = 0, sum = 0, min = Infinity, max = -Infinity;
    if (selection) {
        const b = bounds(selection);
        for (let r = Math.max(0, b.r0); r <= Math.min(rows.length - 1, b.r1); r++) {
            for (let c = Math.max(0, b.c0); c <= Math.min(columns.length - 1, b.c1); c++) {
                count++;
                const value = columns[c].getValue?.(rows[r]);
                if (value !== null && value !== undefined && value !== '') nonEmpty++;
                if (typeof value === 'number' && Number.isFinite(value)) {
                    numbers++; sum += value; min = Math.min(min, value); max = Math.max(max, value);
                }
            }
        }
    }
    return { count, nonEmpty, numbers, sum, average: numbers ? sum / numbers : null, min: numbers ? min : null, max: numbers ? max : null };
}
export function tsvValue(value: GridValue) {
    const text = valueText(value);
    // Keep literal string values (including leading formula characters) as text on paste.
    const safe = typeof value === 'string' && /^[=+\-@]/.test(text) ? "'" + text : text;
    return /[\t\r\n"]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}
export function selectionTsv<T>(rows: readonly T[], columns: readonly DataColumn<T>[], selection: Selection | null) {
    if (!selection) return '';
    const b = bounds(selection);
    const lines: string[] = [];
    for (let r = Math.max(0, b.r0); r <= Math.min(rows.length - 1, b.r1); r++) {
        const cells: string[] = [];
        for (let c = Math.max(0, b.c0); c <= Math.min(columns.length - 1, b.c1); c++) {
            const column = columns[c];
            cells.push(tsvValue(column.getClipboardValue ? column.getClipboardValue(rows[r]) : column.getValue?.(rows[r])));
        }
        lines.push(cells.join('\t'));
    }
    return lines.join('\r\n');
}
export function rowSelection(row: number, rowCount: number, columnCount: number): Selection | null {
    return row >= 0 && row < rowCount && columnCount > 0
        ? { anchor: { row, column: 0 }, focus: { row, column: columnCount - 1 } } : null;
}
export function columnSelection(column: number, rowCount: number, columnCount: number): Selection | null {
    return column >= 0 && column < columnCount && rowCount > 0
        ? { anchor: { row: 0, column }, focus: { row: rowCount - 1, column } } : null;
}

/** Identity-based selection for flat modular views; numeric and string IDs are distinct. */
export interface CellIdentity { rowId: RowId; columnId: string }
export interface IdentitySelection { anchor: CellIdentity; focus: CellIdentity }
export function resolveIdentitySelection(selection: IdentitySelection | null, rows: ReadonlyMap<RowId, number>, columns: ReadonlyMap<string, number>): Selection | null {
    if (!selection) return null;
    const ar = rows.get(selection.anchor.rowId), ac = columns.get(selection.anchor.columnId);
    const fr = rows.get(selection.focus.rowId), fc = columns.get(selection.focus.columnId);
    return ar === undefined || ac === undefined || fr === undefined || fc === undefined ? null
        : { anchor: { row: ar, column: ac }, focus: { row: fr, column: fc } };
}
export function toggleRowIds(selected: ReadonlySet<RowId>, ids: readonly RowId[], checked: boolean): ReadonlySet<RowId> {
    const next = new Set(selected);
    for (const id of ids) checked ? next.add(id) : next.delete(id);
    return next;
}
export function rowIdRange<T>(rows: readonly T[], getId: (row: T) => RowId, from: number, to: number): RowId[] {
    return rows.slice(Math.max(0, Math.min(from, to)), Math.max(from, to) + 1).map(getId);
}
export function nextCell(point: CellCoordinate, key: string, rows: number, columns: number, page: number, control: boolean): CellCoordinate | null {
    if (!rows || !columns) return null;
    let {row, column} = point;
    switch (key) {
        case 'ArrowUp': row = control ? 0 : row - 1; break;
        case 'ArrowDown': row = control ? rows - 1 : row + 1; break;
        case 'ArrowLeft': column = control ? 0 : column - 1; break;
        case 'ArrowRight': column = control ? columns - 1 : column + 1; break;
        case 'Home': column = 0; if (control) row = 0; break;
        case 'End': column = columns - 1; if (control) row = rows - 1; break;
        case 'PageUp': row -= page; break;
        case 'PageDown': row += page; break;
        default: return null;
    }
    return { row: Math.max(0, Math.min(rows - 1, row)), column: Math.max(0, Math.min(columns - 1, column)) };
}
