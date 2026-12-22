import { useCallback } from 'react';
import type { RefObject } from 'react';
import type { VirtualTableHandle } from './types.js';
import type { GridColumn } from './gridTypes.js';
import type { GridState } from './gridModel.js';
import { own } from './gridModel.js';
import { measureColumns } from './engine/columns.js';
import { labelOf } from './useGridData.js';

export function useAutoSize<T, P>(ref: RefObject<VirtualTableHandle | null>, columns: readonly GridColumn<T,P>[],
    rows: () => Iterable<T>, state: GridState, change: (update: (s: GridState) => GridState) => void) {
    return useCallback((ids?: readonly string[], sampleSize?: number) => {
        const viewport = ref.current?.getElement();
        if (!viewport) return;
        const canvas = document.createElement('canvas').getContext('2d');
        if (!canvas) return;
        const font = (selector: string) => {
            const css = getComputedStyle(viewport.querySelector(selector) ?? viewport);
            return [css.fontWeight, css.fontSize, css.fontFamily].join(' ');
        };
        const head = font('.vt__header'), body = font('.vt__cell');
        const requested = ids ? new Set(ids) : null;
        const targets = columns.filter(c => requested ? requested.has(c.id) : !c.hidden);
        const labels = new Map(targets.map(c => [c.id, labelOf(c)]));
        const measured = measureColumns(rows(), targets, id => labels.get(id) ?? id, (text, heading) => {
            const family = heading ? head : body;
            if (canvas.font !== family) canvas.font = family;
            return canvas.measureText(text).width;
        }, state.columns, sampleSize);
        change(s => {
            const next = { ...s.columns };
            for (const [id,width] of measured) next[id] = { ...own(s.columns,id), width };
            return { ...s, columns:next };
        });
    }, [ref, columns, rows, state.columns, change]);
}
