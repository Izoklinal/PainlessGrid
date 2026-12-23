export interface TableSettings {
    version: 1;
    rowHeight?: number;
    stickyHeader?: boolean;
    showHeader?: boolean;
    showGroups?: boolean;
    rowNumbers?: boolean;
    hideScrollbars?: boolean;
}
export const DEFAULT: TableSettings = {version:1};
export function readSettings(value:unknown):TableSettings {
    if(!value||typeof value!=='object'||(value as TableSettings).version!==1)return DEFAULT;
    const v=value as Record<string,unknown>, result:TableSettings={version:1};
    if(typeof v.rowHeight==='number'&&Number.isFinite(v.rowHeight))result.rowHeight=Math.max(24,Math.min(160,Math.round(v.rowHeight)));
    for(const key of ['stickyHeader','showHeader','showGroups','rowNumbers','hideScrollbars'] as const)
        if(typeof v[key]==='boolean')result[key]=v[key];
    return result;
}
