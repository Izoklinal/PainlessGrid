import { useState, useMemo, useEffect, useRef } from 'react';
import { DataGrid } from './DataGrid.js';
import { gridQuery, validatePage } from './engine/source.js';
import type { PageResult, PageSource } from './engine/source.js';
import { defaultGridState, readGridState } from './gridModel.js';
import type { DataGridProps, DataGridHandle } from './gridTypes.js';

export interface PagedDataGridProps<T,P=undefined> extends Omit<DataGridProps<T,P>,'rows'|'queryMode'|'gridRef'> {
    source:PageSource<T>;
    pageSize?:number;
    debounceMs?:number;
}
const integer = new Intl.NumberFormat('ru-RU');
const empty:readonly never[]=[];
export function PagedDataGrid<T,P=undefined>({ source, pageSize=100, debounceMs=200, state:controlled,
    defaultState, storageKey, onStateChange, ...rest }:PagedDataGridProps<T,P>) {
    const limit=Number.isSafeInteger(pageSize) && pageSize>0 ? pageSize : 100;
    const [local,setLocal]=useState(()=>{
        try {
            const saved=storageKey && localStorage.getItem(storageKey);
            if(saved) return readGridState(JSON.parse(saved));
        } catch { /* storage unavailable */ }
        return readGridState({...defaultGridState(),...defaultState});
    });
    const grid=useRef<DataGridHandle>(null);
    const state=controlled ?? local;
    const key=useMemo(()=>JSON.stringify(gridQuery(state,rest.columns,rest.managedFormulas)),[state.filters,state.search,state.sort,state.formulas,rest.columns,rest.managedFormulas]);
    const [position,setPosition]=useState({key,limit,page:0});
    const page=position.key===key && position.limit===limit ? position.page : 0;
    const [refresh,setRefresh]=useState(0);
    const [data,setData]=useState<{key:string;offset:number;source:PageSource<T>;limit:number;result:PageResult<T>}>();
    const [error,setError]=useState('');
    const [busy,setBusy]=useState(true);
    const previousKey=useRef(key);
    useEffect(()=>{
        const controller=new AbortController();
        const delay=previousKey.current===key ? 0 : debounceMs;
        if(position.key!==key || position.limit!==limit) setPosition({key,limit,page:0});
        setBusy(true);setError('');
        const timer=window.setTimeout(async()=>{
            const query={...JSON.parse(key),offset:page*limit,limit};
            previousKey.current=key;
            try {
                const result=validatePage(await source(query,controller.signal),query);
                if(controller.signal.aborted) return;
                const last=Math.max(0,Math.ceil(result.total/limit)-1);
                if(page>last) {setPosition({key,limit,page:last});return;}
                setData({key,limit,offset:query.offset,source,result});
                grid.current?.clearSelection();
                grid.current?.scrollTo({top:0});
            } catch(e) {
                if(!controller.signal.aborted) setError(e instanceof Error?e.message:'Не удалось получить данные.');
            } finally { if(!controller.signal.aborted) setBusy(false); }
        },delay);
        return ()=>{window.clearTimeout(timer);controller.abort();};
    },[source,limit,page,key,refresh,debounceMs]);
    const current=data?.source===source && data.key===key && data.limit===limit;
    const total=current ? data.result.total : 0;
    const rows=current && data.offset===page*limit ? data.result.rows : empty;
    const last=Math.max(0,Math.ceil(total/limit)-1);
    const jump=(page:number)=>setPosition({page,key,limit});
    return <div className="dg__paged">
        <DataGrid {...rest} rows={rows} gridRef={grid} queryMode="manual"
            {...(defaultState?{defaultState}:{})} {...(storageKey?{storageKey}:{})}
            state={state} onStateChange={next=>{if(!controlled)setLocal(next);onStateChange?.(next);}}
            emptyState={busy?'Загрузка…':error || rest.emptyState || 'Нет данных'}/>
        <div className="dg dg__page-nav" aria-busy={busy}>
            <span role="status">{error || (busy?'Загрузка…':'Всего строк '+integer.format(total))}</span>
            <button type="button" disabled={busy} onClick={()=>setRefresh(x=>x+1)}>{error?'Повторить':'Обновить'}</button>
            <span className="dg__spacer" />
            <button type="button" disabled={busy||!page} onClick={()=>jump(0)}>В начало</button>
            <button type="button" disabled={busy||!page} onClick={()=>jump(page-1)}>Назад</button>
            <span>{page+1} / {last+1}</span>
            <button type="button" disabled={busy||page>=last} onClick={()=>jump(page+1)}>Далее</button>
            <button type="button" disabled={busy||page>=last} onClick={()=>jump(last)}>В конец</button>
        </div>
    </div>;
}
