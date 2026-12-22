import { buildRowModel, positiveSize } from '../model.js';
import type { RowModelOptions, RowPosition, GroupPosition, GroupSummaryPosition, RowLayout } from '../model.js';
import { activeFilter, compileFilter, compareGridValues, valueKey, valueText } from '../gridModel.js';
import { own } from '../gridModel.js';
import type { DataColumn, GridState, GridValue, SortRule } from '../gridModel.js';

export interface GroupExpansion { collapsed: boolean; exceptions: ReadonlySet<string> }
export const expandedGroups = (): GroupExpansion => ({ collapsed: false, exceptions: new Set() });

export function toggleRowGroup(previous: GroupExpansion, key: string): GroupExpansion {
    const exceptions = new Set(previous.exceptions);
    if (!exceptions.delete(key)) exceptions.add(key);
    return { ...previous, exceptions };
}

export function groupTotalEnabled(state: GridState, groupId: string): boolean {
    return own(state.groupTotalOverrides ?? {}, groupId) ?? Boolean(state.showGroupTotals);
}
export function setGroupTotal(state: GridState, groupId: string, enabled: boolean): GridState {
    const groupTotalOverrides = { ...state.groupTotalOverrides };
    if (enabled === Boolean(state.showGroupTotals)) delete groupTotalOverrides[groupId];
    else groupTotalOverrides[groupId] = enabled;
    return { ...state, groupTotalOverrides };
}
export function setAllGroupTotals(state: GridState, enabled: boolean): GridState {
    return { ...state, showGroupTotals: enabled, groupTotalOverrides: {} };
}

export function groupColumns<T, C extends DataColumn<T>>(columns: readonly C[], ids: readonly string[] = []) {
    const byId = new Map(columns.map(c => [c.id, c]));
    return [...new Set(ids)].flatMap(id => {
        const c = byId.get(id);
        return c?.getValue && c.groupable !== false ? [c] : [];
    });
}

export interface GroupOrdering<T> {
    rules: readonly SortRule[];
    getValue: (rows: readonly T[], group: GroupPosition, columnId: string) => GridValue;
}

/** Only roots participate. Existing detail trees retain their original depth, IDs and callbacks. */
export function groupedLayout<T>(
    options: RowModelOptions<T>, levels: readonly DataColumn<T>[], expansion: GroupExpansion,
    summarize: (rows: readonly T[]) => string[],
    subtotal?: (rows: readonly T[], group: GroupPosition) => readonly { id: string; height?: number }[],
    ordering?: GroupOrdering<T>,
): { layout: RowLayout<T>; data: RowPosition<T>[] } {
    if (!levels.length || !options.rows.length) {
        const layout = buildRowModel(options);
        return { layout, data: layout.positions };
    }
    const positions: RowLayout<T>['positions'] = [], data: RowPosition<T>[] = [];
    let height = 0;
    const visible: T[] = [];
    const headers: { before: number; header: GroupPosition; subtotals: GroupSummaryPosition[] }[] = [];
    function partition(rows: readonly T[], depth: number, path: string[]) {
        const column = levels[depth];
        if (!column) { for (const row of rows) visible.push(row); return; }
        const groups = new Map<string, { label: string; value: GridValue; members: T[] }>();
        for (const row of rows) {
            const value = column.getValue!(row), key = valueKey(value);
            let group = groups.get(key);
            if (!group) {
                group = { label: valueText(value) || '(Пусто)', value, members: [] };
                groups.set(key, group);
            }
            group.members.push(row);
        }
        const siblings = [...groups].map(([key, { label, value, members }]) => {
            const next = [...path, column.id, key];
            const id = JSON.stringify(next);
            const expanded = expansion.collapsed === expansion.exceptions.has(id);
            const header: GroupPosition = {
                kind: 'group', id, columnId: column.id, label, count: members.length, expanded,
                depth, height: 36, start: 0, end: 0, summaries: [],
            };
            const sortKeys = ordering?.rules.map(rule => rule.columnId === column.id
                ? value : ordering.getValue(members, header, rule.columnId)) ?? [];
            return { next, header, members, sortKeys };
        });
        if (ordering?.rules.length) siblings.sort((a, b) => {
            for (let i = 0; i < ordering.rules.length; i++) {
                const result = compareGridValues(a.sortKeys[i], b.sortKeys[i], ordering.rules[i].direction);
                if (result) return result;
            }
            return 0;
        });
        for (const { next, header, members } of siblings) {
            header.summaries = summarize(members);
            const id = header.id;
            const subtotals: GroupSummaryPosition[] = (subtotal?.(members, header) ?? []).map(item => ({
                kind: 'group-summary', groupId: id, id: JSON.stringify([id, item.id]),
                height: positiveSize(item.height ?? 36, 36), start: 0, end: 0,
            }));
            headers.push({ before: visible.length, header, subtotals });
            if (header.expanded) partition(members, depth + 1, next);
        }
    }
    partition(options.rows, 0, []);
    const model = buildRowModel({ ...options, rows: visible });
    let cursor = 0, root = 0;
    const appendGroups = () => {
        while (cursor < headers.length && headers[cursor].before === root) {
            const { header, subtotals } = headers[cursor++];
            for (const h of [header, ...subtotals]) {
                h.start = height; height += h.height; h.end = height;
                positions.push(h);
            }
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

/** HAVING: evaluate deepest levels first, then parent totals on retained observations.
 * Return roots in their original (already row-sorted) order, independently of expansion. */
export function filterGroupedRoots<T>(
    roots: readonly T[], levels: readonly DataColumn<T>[], filters: readonly import('../gridModel.js').GroupFilter[],
    getValues: (members: readonly T[], group: GroupPosition, ids: readonly string[]) => ReadonlyMap<string,GridValue>,
): readonly T[] {
    const rules = levels.map(column=>filters.filter(f=>f.levelId===column.id && activeFilter(f.filter))
        .map(f=>({id:f.columnId,test:compileFilter(f.filter)})));
    const last = rules.reduce((n,r,i)=>r.length?i:n,-1);
    if(last<0)return roots;
    function partition(items:readonly T[],depth:number,path:string[]):Set<T>{
        if(depth>last)return new Set(items);
        const column=levels[depth];
        const buckets=new Map<string,{value:GridValue,rows:T[]}>();
        for(const row of items){
            const value=column.getValue!(row),key=valueKey(value);
            let bucket=buckets.get(key);
            if(!bucket){bucket={value,rows:[]};buckets.set(key,bucket);}
            bucket.rows.push(row);
        }
        const retained=new Set<T>();
        for(const [key,bucket] of buckets){
            const next=[...path,column.id,key];
            const nested=depth<last?partition(bucket.rows,depth+1,next):null;
            const members=nested?bucket.rows.filter(r=>nested.has(r)):bucket.rows;
            if(!members.length)continue;
            const group:GroupPosition={kind:'group',id:JSON.stringify(next),columnId:column.id,
                label:valueText(bucket.value)||'(Пусто)',count:members.length,expanded:false,depth,height:36,start:0,end:0,summaries:[]};
            const current=rules[depth];
            if(current.length){
                const values=getValues(members,group,[...new Set(current.map(r=>r.id).filter(id=>id!==column.id))]);
                if(!current.every(rule=>rule.test(rule.id===column.id?bucket.value:values.get(rule.id))))continue;
            }
            for(const row of members)retained.add(row);
        }
        return retained;
    }
    const accepted=partition(roots,0,[]);
    return roots.filter(r=>accepted.has(r));
}
