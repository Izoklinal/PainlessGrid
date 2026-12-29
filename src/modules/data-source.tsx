import { useLayoutEffect } from 'react';
import type { GridModule, InteractionContext, ModuleContext } from '../modular/types.js';
import type { SortRule } from '../gridModel.js';
import type { AdvancedFilterState } from '../engine/advancedFiltering.js';
import { buildDataSourceQuery, lastDataSourceOffset, validateDataSourcePage } from '../engine/modularSource.js';
import type { DataSource, DataSourcePage, DataSourceRequest } from '../engine/modularSource.js';
import './data-source.css';
export * from '../engine/modularSource.js';

export interface DataSourceOptions<T>{
    source:DataSource<T>;
    sourceLabel?:string;
    pageSize?:number;
    pageSizes?:readonly number[];
    debounceMs?:number;
    /** Change to invalidate data without changing source identity. */
    revision?:string|number;
}
type Result<T>={key:string;source:DataSource<T>;page?:DataSourcePage<T>;error?:string};
interface State<T>{
    queryKey:string;offset:number;limit:number;refresh:number;
    result?:Result<T>|undefined;
}
const EMPTY:readonly never[]=[];
const EMPTY_FILTERS:ReadonlyMap<string,string>=new Map();
const EMPTY_ADVANCED:AdvancedFilterState={version:1,search:'',filters:[]};
function Pager<T,P>({ctx,options,state,request,queryKey,keyValue,sizes}:{
    ctx:InteractionContext<T,P>;options:DataSourceOptions<T>;state:State<T>;
    request:DataSourceRequest;queryKey:string;keyValue:string;sizes:readonly number[];
}){
    const source=options.source,debounce=options.debounceMs??150;
    const result=state.result?.key===keyValue&&state.result.source===source?state.result:undefined;
    const page=result?.page,total=page?.total??0;
    const update=(patch:Partial<State<T>>)=>ctx.updateState(state,old=>({...old,...patch}));
    useLayoutEffect(()=>{
        // Remember the requested query even before the page arrives. Returning to an
        // earlier filter during an in-flight request must still start at page one.
        if(state.queryKey!==queryKey)update({queryKey,offset:0,limit:request.limit,result:undefined});
        const controller=new AbortController();
        const timer=setTimeout(async()=>{
            try{
                const next=validateDataSourcePage(await source(request,controller.signal),request);
                if(controller.signal.aborted)return;
                const last=lastDataSourceOffset(next.total,request.limit);
                if(request.offset>last){
                    update({queryKey,offset:last,limit:request.limit,result:undefined});
                    return;
                }
                update({queryKey,offset:request.offset,limit:request.limit,result:{key:keyValue,source,page:next}});
                ctx.getTable()?.scrollTo({top:0});
            }catch(error){
                if(!controller.signal.aborted)update({queryKey,offset:request.offset,limit:request.limit,result:{key:keyValue,source,error:error instanceof Error&&error.message?error.message:'Не удалось загрузить данные.'}});
            }
        },debounce);
        return ()=>{clearTimeout(timer);controller.abort();};
    // The key captures the serializable request and refresh/revision; ctx is a render snapshot.
    },[source,keyValue,debounce]);
    const go=(offset:number)=>update({queryKey,offset,limit:request.limit});
    const retry=()=>ctx.updateState(state,old=>({...old,refresh:old.refresh+1}));
    return <div className="pg__source-pager" aria-label={options.sourceLabel??"Серверные данные"} aria-busy={!result}>
        <span>{!result?'Загрузка…':result.error?'Ошибка загрузки':total?('Строки '+(request.offset+1)+'–'+(request.offset+page!.rows.length)+' из '+total):'Нет данных'}</span>
        {result?.error&&<span className="pg__source-error">{result.error}</span>}
        <button type="button" aria-label="Первая страница" disabled={!page||!request.offset} onClick={()=>go(0)}>«</button>
        <button type="button" aria-label="Предыдущая страница" disabled={!page||!request.offset} onClick={()=>go(Math.max(0,request.offset-request.limit))}>‹</button>
        <span>Страница {request.offset/request.limit+1}{page?' / '+Math.max(1,Math.ceil(total/request.limit)):''}</span>
        <button type="button" aria-label="Следующая страница" disabled={!page||request.offset+request.limit>=total} onClick={()=>go(request.offset+request.limit)}>›</button>
        <button type="button" aria-label="Последняя страница" disabled={!page||request.offset+request.limit>=total} onClick={()=>go(lastDataSourceOffset(total,request.limit))}>»</button>
        <label>На странице <select aria-label="Строк на странице" value={request.limit} onChange={e=>update({queryKey,offset:0,limit:Number(e.target.value)})}>{sizes.map(n=><option key={n}>{n}</option>)}</select></label>
        <button type="button" onClick={retry}>{result?.error?'Повторить':'Обновить'}</button>
        <small>Итоги, группы, графики и экспорт — по загруженной странице.</small>
    </div>;
}
export function createDataSourceModule<T,P=undefined>(options:DataSourceOptions<T>):GridModule<T,P>{
    const limit=options.pageSize??100;
    const sizes=[...new Set([...(options.pageSizes??[50,100,250,500]),limit])].sort((a,b)=>a-b);
    if(sizes.some(n=>!Number.isSafeInteger(n)||n<1)||!Number.isFinite(options.debounceMs??150)||(options.debounceMs??150)<0)throw new Error('Некорректные параметры источника.');
    const initial:State<T>={queryKey:'',offset:0,limit,refresh:0};
    function read(ctx:ModuleContext<T,P>){
        const state=ctx.getState(initial);
        const query=buildDataSourceQuery(ctx.inputColumns,ctx.getModuleState<readonly SortRule[]>('sorting',EMPTY),
            ctx.getModuleState('filtering',EMPTY_FILTERS),
            ctx.hasModule('advanced-filtering')?ctx.getModuleState('advanced-filtering',EMPTY_ADVANCED):null);
        const queryKey=JSON.stringify([options.revision,query]);
        const request={...query,offset:state.queryKey===queryKey?state.offset:0,limit:state.limit};
        const keyValue=JSON.stringify([queryKey,request.offset,request.limit,state.refresh]);
        return {state,request,queryKey,keyValue};
    }
    return {
        id:'data-source',remoteQuery:true,conflicts:['editing','formulas'],
        transformRows(ctx){
            const {state,keyValue}=read(ctx),result=state.result;
            return result?.key===keyValue&&result.source===options.source?result.page?.rows??EMPTY:EMPTY;
        },
        renderInteractionStatus(ctx){return <Pager ctx={ctx} options={options} sizes={sizes} {...read(ctx)}/>;},
    };
}
