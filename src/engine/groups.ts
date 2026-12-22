import { buildRowModel } from '../model.js';
import type { RowModelOptions, RowPosition, GroupPosition, RowLayout } from '../model.js';
import { valueKey, valueText } from '../gridModel.js';
import type { DataColumn } from '../gridModel.js';

export interface GroupExpansion { collapsed: boolean; exceptions: ReadonlySet<string> }
export const expandedGroups = (): GroupExpansion => ({ collapsed: false, exceptions: new Set() });

export function toggleRowGroup(previous: GroupExpansion, key: string): GroupExpansion {
    const exceptions = new Set(previous.exceptions);
    if (!exceptions.delete(key)) exceptions.add(key);
    return { ...previous, exceptions };
}

export function groupColumns<T, C extends DataColumn<T>>(columns: readonly C[], ids: readonly string[] = []) {
    const byId = new Map(columns.map(c => [c.id, c]));
    return [...new Set(ids)].flatMap(id => {
        const c = byId.get(id);
        return c?.getValue && c.groupable !== false ? [c] : [];
    });
}

/** Only roots participate. Existing detail trees retain their original depth, IDs and callbacks. */
export function groupedLayout<T>(
    options: RowModelOptions<T>, levels: readonly DataColumn<T>[], expansion: GroupExpansion,
    summarize: (rows: readonly T[]) => string[],
): { layout: RowLayout<T>; data: RowPosition<T>[] } {
    if (!levels.length || !options.rows.length) {
        const layout = buildRowModel(options);
        return { layout, data: layout.positions };
    }
    const positions: RowLayout<T>['positions'] = [], data: RowPosition<T>[] = [];
    let height = 0;
    const visible: T[] = [];
    const headers: { before: number; header: GroupPosition }[] = [];
    function partition(rows: readonly T[], depth: number, path: string[]) {
        const column = levels[depth];
        if (!column) { for (const row of rows) visible.push(row); return; }
        const groups = new Map<string, { label: string; members: T[] }>();
        for (const row of rows) {
            const value = column.getValue!(row), key = valueKey(value);
            let group = groups.get(key);
            if (!group) {
                group = { label: valueText(value) || '(Пусто)', members: [] };
                groups.set(key, group);
            }
            group.members.push(row);
        }
        for (const [key, { label, members }] of groups) {
            const next = [...path, column.id, key];
            const id = JSON.stringify(next);
            const expanded = expansion.collapsed === expansion.exceptions.has(id);
            headers.push({ before: visible.length, header: {
                kind: 'group', id, columnId: column.id, label, count: members.length, expanded,
                depth, height: 36, start: 0, end: 0, summaries: summarize(members),
            } });
            if (expanded) partition(members, depth + 1, next);
        }
    }
    partition(options.rows, 0, []);
    const model = buildRowModel({ ...options, rows: visible });
    let cursor = 0, root = 0;
    const appendGroups = () => {
        while (cursor < headers.length && headers[cursor].before === root) {
            const h = headers[cursor++].header;
            h.start = height; height += h.height; h.end = height;
            positions.push(h);
        }
    };
    for (const p of model.positions) {
        if (p.depth === 0) { appendGroups(); root++; }
        p.start = height; height += p.height; p.end = height;
        data.push(p); positions.push(p);
    }
    appendGroups();
    return { layout: { positions, totalHeight: height }, data };
}
