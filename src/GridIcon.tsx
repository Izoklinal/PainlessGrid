import type { ReactNode } from 'react';

const paths: Record<string, ReactNode> = {
    settings: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/></>,
    groups: <path d="M4 3v15h6M4 8h6M11 5h9v6h-9zM11 15h9v6h-9z" />,
    columns: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/></>,
    paint: <path d="M3 4h15v6H3zM18 7h3v7h-9v3m-2 0h4v5h-4z"/>,
    formula: <path d="M3 20c4 1 4-2 5-8s1-10 6-9M4 10h8m1 3 7 7m0-7-7 7"/>,
    save: <path d="M4 3h12l5 5v13H3V3zm3 0v6h9V3M7 21v-8h10v8"/>,
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    up: <path d="M12 19V5m-6 6 6-6 6 6" />,
    down: <path d="M12 5v14m-6-6 6 6 6-6" />,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    filter: <path d="M4 5h16l-6 7v6l-4 2v-8z" />,
    table: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M10 9v11M3 14h18" /></>,
    eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
    sort: <path d="M8 20V4m-4 4 4-4 4 4m4-4v16m-4-4 4 4 4-4" />,
    sigma: <path d="M19 4H5l8 8-8 8h14" />,
    collapseAll: <path d="M6 4l6 6 6-6M6 20l6-6 6 6" />,
    expandAll: <path d="M6 10l6-6 6 6M6 14l6 6 6-6" />,
    chevron: <path d="m9 6 6 6-6 6" />,
};

export function GridIcon({ name }: { name: keyof typeof paths }) {
    return <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
