import { useMemo, useRef, useState } from 'react';
import { Grid } from '../src/base.js';
import type { GridColumn } from '../src/base.js';
import { MiniModules } from '../src/presets/mini.js';
import { createAdvancedFilteringModule, type AdvancedFilterState } from '../src/modules/advanced-filtering.js';
import { createDataSourceModule } from '../src/modules/data-source.js';
import type { DataSource } from '../src/modules/data-source.js';
import { filterAdvancedRows } from '../src/engine/advancedFiltering.js';
import { createGridSorter } from '../src/engine/sorting.js';
type Row={id:number;brand:string;price:number};
const rows:Row[]=Array.from({length:10003},(_,i)=>({id:i+1,brand:i%2?'Beta':'Alpha',price:i}));
const columns:GridColumn<Row>[]=[
    {id:'id',header:'ID',width:100,getValue:r=>r.id},
    {id:'brand',header:'Бренд',width:150,getValue:r=>r.brand},
    {id:'price',header:'Цена',width:150,getValue:r=>r.price},
];
const getId=(row:Row)=>row.id;
const empty:Row[]=[];
export function DataSourceDemo(){
    const [fail,setFail]=useState(false),[revision,setRevision]=useState(0),[advanced,setAdvanced]=useState(false);
    const [requests,setRequests]=useState(0),[size,setSize]=useState(rows.length);
    const [controlled,setControlled]=useState(false);
    const [filterState,setFilterState]=useState<AdvancedFilterState>({version:1,search:'Alpha',filters:[]});
    const failOnce=useRef(false);
    const source=useMemo<DataSource<Row>>(()=>async(q,signal)=>{
        setRequests(n=>n+1);
        await new Promise<void>((resolve,reject)=>{
            const abort=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};
            const slow=q.quickFilters.some(f=>f.value==='Alpha');
            const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},slow?350:60);
            // Deliberately ignore cancellation for slow requests to test stale-result rejection.
            if(!slow)signal.addEventListener('abort',abort,{once:true});
        });
        if(fail||failOnce.current){failOnce.current=false;throw new Error('Тестовая ошибка сервера');}
        const data=rows.slice(0,size);
        const filtered=q.advancedFilters?filterAdvancedRows(data,columns,q.advancedFilters):data.filter(r=>q.quickFilters.every(f=>String(columns.find(c=>c.id===f.columnId)?.getValue?.(r)).toLowerCase().includes(f.value.toLowerCase())));
        const result=createGridSorter(q.sort.flatMap(rule=>{const column=columns.find(c=>c.id===rule.columnId);return column?[{column,direction:rule.direction}]:[];}))(filtered);
        return {total:result.length,rows:result.slice(q.offset,q.offset+q.limit)};
    },[fail,size]);
    const modules=useMemo(()=>[...MiniModules,...(advanced?[createAdvancedFilteringModule(controlled?{state:filterState,onChange:setFilterState}:{initialState:{version:1,search:'Beta',filters:[]}})]:[]),createDataSourceModule({source,revision,pageSize:50,debounceMs:100})],[source,revision,advanced,controlled,filterState]);
    return <><label><input type="checkbox" checked={fail} onChange={e=>setFail(e.target.checked)}/>Ошибка сервера</label>
        <label><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/>Расширенные фильтры</label>
        <label><input type="checkbox" checked={controlled} onChange={e=>{setControlled(e.target.checked);setAdvanced(true);}}/>Управляемые фильтры</label>
        <button type="button" onClick={()=>setFilterState({version:1,search:'Beta',filters:[]})}>Установить Beta</button>
        <button type="button" onClick={()=>setRevision(n=>n+1)}>Инвалидировать</button>
        <button type="button" onClick={()=>{failOnce.current=true;setRevision(n=>n+1);}}>Один сбой</button>
        <button type="button" onClick={()=>setSize(72)}>Сократить данные</button><output aria-label="Запросов">{requests}</output>
        <Grid rows={empty} columns={columns} getRowId={getId} modules={modules} ariaLabel="Server source"/>
    </>;
}
