import { useState } from 'react';
import type { GridMenuTarget, InteractionContext, ModuleContext, ResolvedGridColumn } from '../modular/types.js';
import { valueText } from '../engine/values.js';
import { compileFilter } from '../engine/filtering.js';
import './filtering.css';

type FilterState = ReadonlyMap<string, string>;
const EMPTY: FilterState = new Map();

function setFilter<T,P>(ctx:ModuleContext<T,P>,id:string,text:string){
    ctx.updateState(EMPTY,previous=>{const next=new Map(previous);if(text)next.set(id,text);else next.delete(id);return next;});
}
function FilterSettings<T,P>({ctx}:{ctx:InteractionContext<T,P>}) {
    const [search,setSearch]=useState('');
    const values=ctx.getState(EMPTY);
    const columns=ctx.columns.filter(c=>c.getValue&&c.filterable!==false&&((c.label??c.id)+' '+c.id).toLocaleLowerCase().includes(search.toLocaleLowerCase()));
    return <div className="pg__settings-fields"><h3>Фильтры</h3>
        <input type="search" aria-label="Поиск фильтров" placeholder="Поиск по колонке" value={search} onChange={e=>setSearch(e.target.value)}/>
        {columns.map(c=><label className="pg__settings-field" key={c.id}><span>{c.label}{c.hidden?' (скрыта)':''}</span>
            <input aria-label={'Условие: '+c.label} value={values.get(c.id)??''} onChange={e=>setFilter(ctx,c.id,e.target.value)}/>
        </label>)}
        {!columns.length&&<span>Нет подходящих колонок.</span>}
        <button type="button" disabled={!values.size} onClick={()=>ctx.updateState(EMPTY,()=>EMPTY)}>Сбросить фильтры</button>
    </div>;
}
export const FilteringModule = Object.freeze({
    id: 'filtering', preset: 'text-map' as const,
    showFilters: true,
    settingsTabs<T,P>(ctx:InteractionContext<T,P>) {if(ctx.hasModule('advanced-filtering'))return [];return [{id:'filters',label:'Фильтры',render:()=> <FilterSettings ctx={ctx}/>}];},
    contextMenuItems<T,P>(ctx:InteractionContext<T,P>,target:GridMenuTarget) {
        if(ctx.hasModule('advanced-filtering'))return [];
        const col=target.kind==='table'?undefined:ctx.columns.find(c=>c.id===target.columnId&&c.getValue&&c.filterable!==false);
        const values=ctx.getState(EMPTY);
        const row=target.kind==='cell'?ctx.rows[ctx.rowIndex.get(target.rowId)??-1]:undefined;
        const raw=col&&row!==undefined?col.getValue?.(row):null;
        const text=valueText(raw);
        return [
            ...(col&&text?[{id:'by-cell',group:'Данные',label:'Фильтр по значению ячейки',run:()=>setFilter(ctx,col.id,text)}]:[]),
            ...(col?[{id:'clear-one',group:'Данные',label:'Сбросить фильтр столбца',disabled:!values.has(col.id),run:()=>setFilter(ctx,col.id,'')}]:[]),
            {id:'clear',group:'Данные',label:'Сбросить фильтры',disabled:!values.size,run:()=>ctx.updateState(EMPTY,()=>EMPTY)},
        ];
    },
    filterRows<T, P>(ctx: ModuleContext<T, P>): readonly T[] {
        if(ctx.hasModule('advanced-filtering'))return ctx.rows;
        const values = ctx.getState(EMPTY);
        const tests = ctx.columns.flatMap(column => {
            const value = values.get(column.id);
            return value?.trim() && column.getValue && column.filterable !== false
                ? [{ getValue: column.getValue, test: compileFilter({ mode: 'and', clauses: [{ operator: 'contains', value }] }) }]
                : [];
        });
        return tests.length ? ctx.rows.filter(row => tests.every(({ getValue, test }) => test(getValue(row)))) : ctx.rows;
    },
    decorateColumns<T, P>(ctx: ModuleContext<T, P>): readonly ResolvedGridColumn<T, P>[] {
        if(ctx.hasModule('advanced-filtering'))return ctx.columns;
        const values = ctx.getState(EMPTY);
        return ctx.columns.map(column => {
            if (!column.getValue || column.filterable === false) return column;
            return {
                ...column,
                filterContent: <input className="pg__filter" type="text" aria-label={'Фильтр: ' + column.label}
                    value={values.get(column.id) ?? ''}
                    onChange={event => {
                        const text = event.target.value;
                        ctx.updateState(EMPTY, previous => {
                            const next = new Map(previous);
                            if (text) next.set(column.id, text); else next.delete(column.id);
                            return next;
                        });
                    }} />,
            };
        });
    },
});
