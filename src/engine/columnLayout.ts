import type { GridLayoutColumn } from '../gridModel.js';
import type { PinSide } from '../model.js';

export interface ColumnLayoutOverride {
    id: string;
    hidden?: boolean;
    pin?: PinSide | null;
    width?: number;
}
export interface ColumnLayoutState {
    version: 1;
    order: readonly string[];
    overrides: readonly ColumnLayoutOverride[];
}
export const emptyColumnLayout: ColumnLayoutState = Object.freeze({ version: 1, order: Object.freeze([]), overrides: Object.freeze([]) });
export const clampColumnWidth = (width: number) => Math.max(48, Math.min(1200, Math.round(width)));
/** Strictly validate persisted/user-supplied data; do not merge arbitrary object keys. */
export function readColumnLayout(value: unknown): ColumnLayoutState | null {
    if (!value || typeof value !== 'object') return null;
    const v = value as Record<string, unknown>;
    if (v.version !== 1 || !Array.isArray(v.order) || !Array.isArray(v.overrides)) return null;
    const order = [...new Set(v.order.filter((id): id is string => typeof id === 'string'))];
    const overrides = new Map<string, ColumnLayoutOverride>();
    for (const item of v.overrides) {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue;
        const entry: ColumnLayoutOverride = { id: item.id };
        if (typeof item.hidden === 'boolean') entry.hidden = item.hidden;
        if (item.pin === null || item.pin === 'left' || item.pin === 'right') entry.pin = item.pin;
        if (typeof item.width === 'number' && Number.isFinite(item.width)) entry.width = clampColumnWidth(item.width);
        overrides.set(entry.id, entry);
    }
    return { version: 1, order, overrides: [...overrides.values()] };
}
export function applyColumnLayout<C extends GridLayoutColumn>(columns: readonly C[], state: ColumnLayoutState): C[] {
    const overrides = new Map(state.overrides.map(p => [p.id, p]));
    const order = new Map(state.order.map((id, i) => [id, i]));
    const resolved = columns.map(c => {
        const p = overrides.get(c.id);
        if (!p) return c;
        const next = { ...c };
        if (p.hidden !== undefined && c.hideable !== false) next.hidden = p.hidden;
        if (p.pin !== undefined) { if (p.pin === null) delete next.pin; else next.pin = p.pin; }
        if (p.width !== undefined && c.resizable !== false) { next.width = p.width; next.grow = 0; }
        return next;
    });
    // Corrupt/outdated presets may hide everything. Preserve one initially visible data column.
    if (resolved.length && resolved.every(c => c.hidden)) {
        const index = columns.findIndex(c => !c.hidden);
        if (index >= 0) resolved[index] = { ...resolved[index], hidden: false };
    }
    resolved.sort((a, b) => (order.get(a.id) ?? state.order.length) - (order.get(b.id) ?? state.order.length));
    return [...resolved.filter(c => c.pin === 'left'), ...resolved.filter(c => !c.pin), ...resolved.filter(c => c.pin === 'right')];
}
export function patchColumnLayout(state: ColumnLayoutState, ids: readonly string[], patch: Omit<ColumnLayoutOverride,'id'>): ColumnLayoutState {
    const overrides = new Map(state.overrides.map(p => [p.id, p]));
    for (const id of ids) overrides.set(id, { ...overrides.get(id), ...patch, id });
    return { ...state, overrides: [...overrides.values()] };
}
export function moveLayoutColumn<C extends GridLayoutColumn>(columns: readonly C[], state: ColumnLayoutState, source: string, target: string, after: boolean): ColumnLayoutState {
    if (source === target) return state;
    const list = applyColumnLayout(columns, state);
    const moving = list.find(c => c.id === source), destination = list.find(c => c.id === target);
    if (!moving || !destination) return state;
    const order = list.map(c => c.id).filter(id => id !== source);
    order.splice(order.indexOf(target) + Number(after), 0, source);
    // Keep references to currently absent columns for future schema changes.
    const present = new Set(list.map(c => c.id));
    order.push(...state.order.filter(id => !present.has(id)));
    return patchColumnLayout({ ...state, order }, [source], { pin: destination.pin ?? null });
}
