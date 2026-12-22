/** Pure layout helpers. No React or business dependencies. */
export type RowId = string | number;
export type PinSide = 'left' | 'right';

export interface LayoutColumn {
    id: string;
    width: number;
    pin?: PinSide;
    hidden?: boolean;
    /** Share extra viewport width proportionally. */
    grow?: number;
}

export interface ColumnPosition<C extends LayoutColumn> {
    column: C;
    width: number;
    pin: PinSide | undefined;
    offset: number;
    index: number;
    start: number;
    end: number;
    edge: boolean;
}

export interface RowPosition<T> {
    row: T;
    id: RowId;
    depth: number;
    index: number;
    rootId: RowId;
    isLastInGroup: boolean;
    expanded: boolean;
    expandable: boolean;
    height: number;
    start: number;
    end: number;
}

export interface RowModelOptions<T> {
    rows: readonly T[];
    getRowId: (row: T) => RowId;
    getChildren?: ((row: T) => readonly T[] | undefined) | undefined;
    canExpand?: ((row: T) => boolean) | undefined;
    expandedIds: ReadonlySet<RowId>;
    rowHeight: number | ((row: T, depth: number) => number);
}

export function positiveSize(value: number, fallback: number): number {
    return Number.isFinite(value) && value > 0
        ? Math.max(1, Math.round(value))
        : fallback;
}

export function buildRowModel<T>(options: RowModelOptions<T>) {
    const positions: RowPosition<T>[] = [];
    const visited = new Set<RowId>();
    let totalHeight = 0;

    function visit(row: T, depth: number, rootId: RowId) {
        const id = options.getRowId(row);
        if (visited.has(id)) {
            throw new Error('VirtualTable: duplicate row id: ' + String(id));
        }
        visited.add(id);

        const requestedExpansion = options.expandedIds.has(id);
        const children = (!options.canExpand || requestedExpansion)
            ? options.getChildren?.(row)
            : undefined;
        const expandable = options.canExpand?.(row) ?? Boolean(children?.length);
        const expanded = expandable && requestedExpansion && Boolean(children?.length);
        const height = positiveSize(
            typeof options.rowHeight === 'function'
                ? options.rowHeight(row, depth)
                : options.rowHeight,
            48,
        );
        const start = totalHeight;
        totalHeight += height;

        positions.push({
            row, id, depth, rootId, height, start, end: totalHeight,
            index: positions.length,
            isLastInGroup: false,
            expanded, expandable,
        });

        if (expanded && children) {
            for (const child of children) visit(child, depth + 1, rootId);
        }
    }

    for (const row of options.rows) {
        visit(row, 0, options.getRowId(row));
        positions[positions.length - 1].isLastInGroup = true;
    }

    return { positions, totalHeight };
}

export function buildColumnModel<C extends LayoutColumn>(
    columns: readonly C[],
    viewportWidth: number,
    minScrollableWidth = 80,
) {
    const ids = new Set<string>();
    const visible = columns.filter(column => !column.hidden);
    for (const column of visible) {
        if (ids.has(column.id)) throw new Error('VirtualTable: duplicate column id: ' + column.id);
        ids.add(column.id);
    }

    const ordered = [
        ...visible.filter(c => c.pin === 'left'),
        ...visible.filter(c => !c.pin),
        ...visible.filter(c => c.pin === 'right'),
    ];
    const minWidths = ordered.map(c => positiveSize(c.width, 120));
    const baseWidth = minWidths.reduce((sum, width) => sum + width, 0);
    const surplus = Math.max(0, Math.floor(viewportWidth) - baseWidth);
    const weights = ordered.map(c =>
        typeof c.grow === 'number' && Number.isFinite(c.grow) && c.grow > 0 ? c.grow : 0,
    );
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    let distributed = 0;
    let consumedWeight = 0;
    const positions: ColumnPosition<C>[] = [];
    let totalWidth = 0;

    ordered.forEach((column, index) => {
        consumedWeight += weights[index];
        const target = totalWeight > 0 ? Math.floor(surplus * consumedWeight / totalWeight) : 0;
        const width = minWidths[index] + target - distributed;
        distributed = target;
        const start = totalWidth;
        totalWidth += width;
        positions.push({
            column, width, pin: column.pin, offset: 0, index,
            start, end: totalWidth, edge: false,
        });
    });

    // Keep a useful scrollable area on narrow screens. Release the inner
    // pinned columns first, without changing their visual order.
    let left = positions.filter(p => p.pin === 'left');
    let right = positions.filter(p => p.pin === 'right');
    let leftWidth = left.reduce((sum, p) => sum + p.width, 0);
    let rightWidth = right.reduce((sum, p) => sum + p.width, 0);

    if (viewportWidth > 0 && totalWidth > viewportWidth && minScrollableWidth > 0) {
        const budget = Math.max(0, viewportWidth - minScrollableWidth);
        while (leftWidth + rightWidth > budget && (left.length || right.length)) {
            const releaseLeft = left.length > 0 && (!right.length || leftWidth >= rightWidth);
            const position = releaseLeft ? left.pop()! : right.shift()!;
            position.pin = undefined;
            if (releaseLeft) leftWidth -= position.width;
            else rightWidth -= position.width;
        }
    }

    let offset = 0;
    for (const position of left) {
        position.offset = offset;
        offset += position.width;
    }
    offset = 0;
    for (const position of [...right].reverse()) {
        position.offset = offset;
        offset += position.width;
    }
    if (left.length) left[left.length - 1].edge = true;
    if (right.length) right[0].edge = true;

    const middle = positions.filter(p => !p.pin);

    return { positions, left, middle, right, leftWidth, rightWidth, totalWidth };
}

export interface WindowRange {
    start: number;
    end: number;
}

/** Find the contiguous window in a sorted list of nonoverlapping positions. */
export function getWindow(
    positions: readonly { start: number; end: number }[],
    startPixel: number,
    viewportSize: number,
    overscan: number,
    enabled = true,
): WindowRange {
    const count = positions.length;
    if (!enabled) return { start: 0, end: count };
    if (!count) return { start: 0, end: 0 };

    const min = Math.max(0, startPixel);
    const max = min + Math.max(1, viewportSize);
    const extra = Number.isFinite(overscan) ? Math.max(0, Math.floor(overscan)) : 0;

    let low = 0;
    let high = count;
    while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (positions[mid].end <= min) low = mid + 1;
        else high = mid;
    }
    const start = Math.max(0, Math.min(count - 1, low) - extra);

    high = count;
    while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (positions[mid].start < max) low = mid + 1;
        else high = mid;
    }
    return { start, end: Math.min(count, Math.max(start + 1, low + extra)) };
}

/** Synthetic group headers have no data row and never consume a selection index. */
export interface GroupPosition {
    kind: 'group';
    id: string;
    columnId: string;
    label: string;
    count: number;
    expanded: boolean;
    depth: number;
    summaries: string[];
    start: number;
    end: number;
    height: number;
}
/** Group totals are synthetic, use normal virtual geometry and never consume data indexes. */
export interface GroupSummaryPosition {
    kind: 'group-summary';
    id: string;
    groupId: string;
    start: number;
    end: number;
    height: number;
}
export interface RowLayout<T> {
    positions: (RowPosition<T> | GroupPosition | GroupSummaryPosition)[];
    totalHeight: number;
}

/** Row pin keys distinguish numeric and string IDs. */
export type RowPinSide = 'top' | 'bottom';
export type RowPins = Readonly<Record<string, RowPinSide>>;

export function partitionPinnedRows<T>(layout: RowLayout<T>, pins?: RowPins) {
    const top: RowPosition<T>[] = [], bottom: RowPosition<T>[] = [];
    if (!pins || !Object.keys(pins).length) return { top, bottom, body: layout, topHeight: 0, bottomHeight: 0 };
    const middle: RowLayout<T>['positions'] = [];
    for (const p of layout.positions) {
        const key = typeof p.id + ':' + String(p.id);
        const pin = 'kind' in p || !Object.prototype.hasOwnProperty.call(pins,key) ? undefined : pins[key];
        if (!('kind' in p) && pin === 'top') top.push(p);
        else if (!('kind' in p) && pin === 'bottom') bottom.push(p);
        else middle.push(p);
    }
    if (!top.length && !bottom.length) return { top, bottom, body: layout, topHeight: 0, bottomHeight: 0 };
    let index = 0;
    const rebase = <R extends RowPosition<T> | GroupPosition | GroupSummaryPosition>(positions: R[]) => {
        let height = 0;
        const result = positions.map(p => {
            const start = height; height += p.height;
            return { ...p, start, end: height, ...('kind' in p ? {} : { index: index++ }) } as R;
        });
        return { positions: result, totalHeight: height };
    };
    const t = rebase(top), body = rebase(middle), b = rebase(bottom);
    return { top: t.positions, body, bottom: b.positions, topHeight: t.totalHeight, bottomHeight: b.totalHeight };
}
