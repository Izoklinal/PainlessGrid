import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface ColumnSnapshot {
    width: number;
    top: number;
    height: number;
    grabOffset: number;
    node: HTMLDivElement;
}

/** Capture just the mounted part of a virtual column; never render the whole data set. */
export function captureColumn(viewport: HTMLElement, id: string, startX: number): ColumnSnapshot | null {
    const header = Array.from(viewport.querySelectorAll<HTMLElement>('th[data-dg-header-id]')).find(el => el.dataset.dgHeaderId === id);
    if (!header) return null;
    const rect = header.getBoundingClientRect(), bounds = viewport.getBoundingClientRect();
    const top = Math.max(bounds.top + viewport.clientTop, rect.top);
    const bottom = bounds.top + viewport.clientTop + viewport.clientHeight;
    if (bottom <= top) return null;
    const node = document.createElement('div');
    node.className = 'dg__column-ghost-content';
    node.setAttribute('inert', '');
    const cells = [header, ...Array.from(viewport.querySelectorAll<HTMLElement>('[data-dg-column-id]')).filter(el => el.dataset.dgColumnId === id)];
    const stickyBottom = viewport.querySelector('thead')?.getBoundingClientRect().bottom ?? top;
    for (const cell of cells) {
        const r = cell.getBoundingClientRect();
        const visibleTop = cell.closest('tbody') ? Math.max(top, stickyBottom, r.top) : Math.max(top, r.top);
        const visibleBottom = Math.min(bottom, r.bottom);
        if (visibleBottom <= visibleTop) continue;
        const clip = document.createElement('div');
        clip.style.cssText = `position:absolute;left:0;top:${visibleTop - top}px;width:100%;height:${visibleBottom - visibleTop}px;overflow:hidden`;
        const table = document.createElement('table');
        table.style.cssText = `position:absolute;top:${r.top - visibleTop}px;left:0;width:100%;table-layout:fixed;border-spacing:0;border-collapse:separate`;
        const tr = table.createTBody().insertRow();
        const copy = cell.cloneNode(true) as HTMLElement;
        const originals = [cell, ...Array.from(cell.querySelectorAll<HTMLElement | SVGElement>('*'))];
        const clones = [copy, ...Array.from(copy.querySelectorAll<HTMLElement | SVGElement>('*'))];
        // Freeze computed visual properties, including report-specific theme rules and inline charts.
        const props = ['display','box-sizing','font','font-size','font-weight','line-height','letter-spacing','text-align','text-transform','white-space','color','background-color','background-image','border','border-radius','padding','margin','overflow','text-overflow','align-items','justify-content','flex-direction','gap','width','height','min-width','max-width','min-height','max-height','opacity','fill','stroke','stroke-width','stroke-dasharray','transform','vertical-align','box-shadow'];
        originals.forEach((original, i) => {
            const clone = clones[i], computed = getComputedStyle(original);
            clone.removeAttribute('id');
            for (const prop of props) clone.style.setProperty(prop, computed.getPropertyValue(prop));
            clone.removeAttribute('tabindex');
        });
        copy.style.position = 'static'; copy.style.left = 'auto'; copy.style.right = 'auto'; copy.style.top = 'auto';
        copy.style.width = rect.width + 'px'; copy.style.height = r.height + 'px';
        tr.append(copy); clip.append(table); node.append(clip);
    }
    return { width: rect.width, top, height: bottom - top, grabOffset: startX - rect.left, node };
}

export function ColumnDragPreview({ snapshot, x }: { snapshot: ColumnSnapshot; x: number }) {
    const ref = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => { ref.current?.append(snapshot.node); return () => snapshot.node.remove(); }, [snapshot]);
    return createPortal(<div ref={ref} className="dg__column-ghost" aria-hidden="true"
        style={{ left: Math.max(0, Math.min(window.innerWidth - snapshot.width, x - snapshot.grabOffset)), top: snapshot.top, width: snapshot.width, height: snapshot.height }} />, document.body);
}
