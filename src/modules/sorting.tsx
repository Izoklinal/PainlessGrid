import type { GridMenuTarget, InteractionContext, ModuleContext, ResolvedGridColumn } from '../modular/types.js';
import { createGridSorter } from '../engine/sorting.js';
import type { SortRule } from '../gridModel.js';
import './sorting.css';

const EMPTY: readonly SortRule[] = [];

export function toggleSort(rules: readonly SortRule[], id: string, multiple: boolean): readonly SortRule[] {
    const current = rules.find(rule => rule.columnId === id);
    const direction = !current ? 'asc' : current.direction === 'asc' ? 'desc' : null;
    if (!multiple) return direction ? [{ columnId: id, direction }] : [];
    if (!current) return [...rules, { columnId: id, direction: 'asc' }];
    return direction ? rules.map(rule => rule === current ? { columnId: id, direction } : rule) : rules.filter(rule => rule !== current);
}

export function SortingModuleRows<T, P>({ rows, columns, getState }: ModuleContext<T, P>): readonly T[] {
    const rules = getState(EMPTY).flatMap(rule => {
        const column = columns.find(c => c.id === rule.columnId);
        return column?.getValue && column.sortable !== false ? [{ column, direction: rule.direction }] : [];
    });
    return createGridSorter(rules)(rows);
}

function SortSettings<T,P>({ctx}:{ctx:InteractionContext<T,P>}) {
    const all=ctx.columns.filter(c=>c.getValue&&c.sortable!==false), rules=ctx.getState(EMPTY).filter(r=>all.some(c=>c.id===r.columnId));
    const set=(next:readonly SortRule[])=>ctx.updateState(EMPTY,()=>next);
    const available=all.filter(c=>!rules.some(r=>r.columnId===c.id));
    const move=(i:number,d:number)=>{const next=[...rules];[next[i],next[i+d]]=[next[i+d],next[i]];set(next);};
    return <div className="pg__settings-fields"><h3>Сортировка</h3>
        {rules.map((r,i)=><div className="pg__sort-setting" key={r.columnId}>
            <span>{all.find(c=>c.id===r.columnId)?.label??r.columnId}</span>
            <select aria-label={'Направление: '+r.columnId} value={r.direction} onChange={e=>set(rules.map(rule=>rule===r?{...r,direction:e.target.value==='asc'?'asc':'desc'}:rule))}>
                <option value="asc">По возрастанию</option><option value="desc">По убыванию</option>
            </select>
            <button type="button" disabled={i===0} aria-label={'Поднять сортировку: '+r.columnId} onClick={()=>move(i,-1)}>↑</button>
            <button type="button" disabled={i===rules.length-1} aria-label={'Опустить сортировку: '+r.columnId} onClick={()=>move(i,1)}>↓</button>
            <button type="button" aria-label={'Удалить сортировку: '+r.columnId} onClick={()=>set(rules.filter(rule=>rule!==r))}>×</button>
        </div>)}
        {!rules.length&&<span>Сортировка не задана.</span>}
        <select aria-label="Добавить сортировку" value="" disabled={!available.length} onChange={e=>{if(e.target.value)set([...rules,{columnId:e.target.value,direction:'asc'}]);}}>
            <option value="">Добавить колонку</option>{available.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <button type="button" disabled={!rules.length} onClick={()=>set(EMPTY)}>Сбросить сортировку</button>
    </div>;
}
export const SortingModule = Object.freeze({
    id: 'sorting', preset: 'sort-rules' as const,
    sortRows: SortingModuleRows,
    settingsTabs<T,P>(ctx:InteractionContext<T,P>) {return [{id:'sort',label:'Сортировка',render:()=> <SortSettings ctx={ctx}/>}];},
    contextMenuItems<T,P>(ctx:InteractionContext<T,P>,target:GridMenuTarget) {
        const col=target.kind==='table'?undefined:ctx.columns.find(c=>c.id===target.columnId&&c.getValue&&c.sortable!==false);
        const rules=ctx.getState(EMPTY);
        const set=(direction:'asc'|'desc')=>ctx.updateState(EMPTY,old=>col?[...old.filter(r=>r.columnId!==col.id),{columnId:col.id,direction}]:old);
        return [
            ...(col?[
                {id:'asc',group:'Данные',label:'По возрастанию',checked:rules.some(r=>r.columnId===col.id&&r.direction==='asc'),run:()=>set('asc')},
                {id:'desc',group:'Данные',label:'По убыванию',checked:rules.some(r=>r.columnId===col.id&&r.direction==='desc'),run:()=>set('desc')},
                {id:'clear-one',group:'Данные',label:'Сбросить сортировку столбца',disabled:!rules.some(r=>r.columnId===col.id),run:()=>ctx.updateState(EMPTY,old=>old.filter(r=>r.columnId!==col.id))},
            ]:[]),
            {id:'clear',group:'Данные',label:'Сбросить сортировки',disabled:!rules.length,run:()=>ctx.updateState(EMPTY,()=>EMPTY)},
        ];
    },
    decorateColumns<T, P>(ctx: ModuleContext<T, P>): readonly ResolvedGridColumn<T, P>[] {
        const rules = ctx.getState(EMPTY);
        return ctx.columns.map(column => {
            if (!column.getValue || column.sortable === false) return column;
            const index = rules.findIndex(rule => rule.columnId === column.id);
            const current = rules[index];
            return {
                ...column,
                headerProps: {
                    ...column.headerProps,
                    'aria-sort': index === 0 ? (current.direction === 'asc' ? 'ascending' : 'descending') : undefined,
                },
                header: <button type="button" className="pg__sort" title="Сортировка; Shift — добавить столбец"
                    aria-label={'Сортировка: ' + column.label}
                    onClick={event => ctx.updateState(EMPTY, previous => toggleSort(previous, column.id, event.shiftKey))}>
                    <span>{column.header}</span>
                    {current && <span className="pg__sort-indicator">{current.direction === 'asc' ? '↑' : '↓'}{rules.length > 1 ? index + 1 : ''}</span>}
                </button>,
            };
        });
    },
});
