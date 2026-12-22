import type { buildColumnModel, LayoutColumn, ColumnPosition } from './model.js';

/** Hit testing uses actual rendered edges, not content padding or column indices. */
export function resizeEdge(
    x: number,
    current: { left: number; right: number; resizable: boolean },
    previous?: { right: number; resizable: boolean },
): 'previous' | 'current' | null {
    if (previous?.resizable && Math.abs(previous.right - current.left) <= 2 &&
        Math.abs(x - current.left) <= 5) return 'previous';
    if (current.resizable && Math.abs(x - current.right) <= 5) return 'current';
    return null;
}
export function dragStarted(startX: number, startY: number, x: number, y: number) {
    return Math.hypot(x - startX, y - startY) >= 5;
}
export function dropAfter(x: number, left: number, width: number) {
    return x >= left + width / 2;
}

/** Real screen geometry with sticky regions, independent of temporary CSS translations. */
export function columnScreenLeft(position: ColumnPosition<LayoutColumn>, viewportWidth: number, scrollLeft: number) {
    const natural = position.start - scrollLeft;
    if (position.pin === 'left') return Math.max(natural, position.offset);
    if (position.pin === 'right') return Math.min(natural, viewportWidth - position.offset - position.width);
    return natural;
}

/** Use the unanimated layout as the hit-test surface, so moving neighbors never oscillate. */
export function columnAtPoint<C extends LayoutColumn>(
    model: ReturnType<typeof buildColumnModel<C>>, x: number, viewportWidth: number, scrollLeft: number,
) {
    if (x < 0 || x >= viewportWidth) return undefined;
    for (const position of [...model.left, ...model.right, ...model.middle]) {
        const left = columnScreenLeft(position, viewportWidth, scrollLeft);
        if (x >= left && x < left + position.width) return { position, after: dropAfter(x, left, position.width) };
    }
    return undefined;
}

/** Preview uses exactly the same geometry solver as the committed virtual table. */
export function columnPreviewOffsets<C extends LayoutColumn>(
    before: ReturnType<typeof buildColumnModel<C>>, after: ReturnType<typeof buildColumnModel<C>>, viewportWidth: number, scrollLeft: number,
): Map<string, number> {
    const nextById = new Map(after.positions.map(p => [p.column.id, p]));
    const offsets = new Map<string, number>();
    for (const position of before.positions) {
        const destination = nextById.get(position.column.id);
        if (!destination) continue;
        const delta = columnScreenLeft(destination, viewportWidth, scrollLeft) -
            columnScreenLeft(position, viewportWidth, scrollLeft);
        if (delta) offsets.set(position.column.id, delta);
    }
    return offsets;
}
