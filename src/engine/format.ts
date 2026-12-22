import { activeClause, matchClause, valueText } from '../gridModel.js';
import type { DataColumn, FormatRule, GridValue } from '../gridModel.js';

export function defaultRule(): FormatRule {
    return { kind: 'condition', target: 'background', color: '#16a34a', lowColor: '#dc2626', operator: 'gt', value: '0' };
}
export function blend(a: string, b: string, ratio: number) {
    const channel = (hex: string, index: number) => parseInt(hex.slice(index, index + 2), 16);
    return '#' + [1,3,5].map(i => {
        const start = channel(a, i);
        return Math.round(start + (channel(b, i) - start) * ratio).toString(16).padStart(2, '0');
    }).join('');
}
export interface CellPaint { color?: string; backgroundColor?: string; bar?: string }
const finite = (value: GridValue): value is number => typeof value === 'number' && Number.isFinite(value);

/** Build shared statistics once per configured column, never once per cell. */
export function compilePaint<T>(column: DataColumn<T>, rules: readonly FormatRule[],
    columns: readonly DataColumn<T>[], rows: () => Iterable<T>) {
    const read = column.getValue;
    if (!read || !rules.length) return undefined;
    let min = Infinity, max = -Infinity;
    const ranked = rules.some(r => r.kind === 'top' || r.kind === 'bottom') ? [] as number[] : null;
    if (ranked || rules.some(r => r.kind === 'scale' || r.kind === 'bar')) {
        for (const row of rows()) {
            const v = read(row);
            if (!finite(v)) continue;
            min = Math.min(min, v); max = Math.max(max, v);
            ranked?.push(v);
        }
        ranked?.sort((a,b) => a-b);
    }
    const compiled = rules.map(rule => {
        const compare = columns.find(c => c.id === rule.compareTo)?.getValue;
        const n = Math.min(ranked?.length ?? 0, Math.max(1, Math.trunc(Number(rule.value)) || 1));
        const threshold = ranked?.[rule.kind === 'top' ? ranked.length - n : n - 1];
        return { rule, compare, threshold };
    });
    return (row: T): CellPaint => {
        const value = read(row), paint: CellPaint = {};
        for (const { rule, compare, threshold } of compiled) {
            let color = rule.color;
            if (rule.kind === 'condition') {
                if (rule.compareTo && !compare) continue;
                const clause = compare ? { ...rule, value: valueText(compare(row)) } : rule;
                if (!activeClause(clause) || !matchClause(value, clause)) continue;
            } else if (rule.kind === 'zero') {
                if (!finite(value) || value === 0) continue;
                color = value < 0 ? rule.lowColor : rule.color;
            } else {
                if (!finite(value) || min > max) continue;
                if (rule.kind === 'scale') {
                    if (max === min) continue;
                    color = blend(rule.lowColor, rule.color, Math.max(0, Math.min(1, (value-min)/(max-min))));
                } else if (rule.kind === 'bar') {
                    const lo = Math.min(0,min), hi = Math.max(0,max);
                    if (hi === lo || !value) continue;
                    const pct = (v: number) => 100 * (v-lo) / (hi-lo);
                    const a = pct(Math.min(0,value)), b = pct(Math.max(0,value));
                    const fill = (value < 0 ? rule.lowColor : rule.color) + '45';
                    paint.bar = 'linear-gradient(to right, transparent ' + a + '%, ' + fill + ' ' + a + '%, ' + fill + ' ' + b + '%, transparent ' + b + '%)';
                    continue;
                } else if (threshold === undefined || (rule.kind === 'top' ? value < threshold : value > threshold)) continue;
            }
            if (rule.target === 'text') paint.color = color;
            else paint.backgroundColor = 'color-mix(in srgb, ' + color + ' 22%, var(--vt-resolved-surface))';
        }
        return paint;
    };
}
