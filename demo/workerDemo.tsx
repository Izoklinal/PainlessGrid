import { useMemo, useState } from 'react';
import { Grid } from '../src/base.js';
import type { GridColumn } from '../src/base.js';
import { MiniModules } from '../src/presets/mini.js';
import { AdvancedFilteringModule } from '../src/modules/advanced-filtering.js';
import { useWorkerModule } from '../src/modules/worker.js';
import type { WorkerColumn } from '../src/modules/worker.js';

declare const DEMO_MODULAR_WORKER:string;
type Row={id:number;brand:string;price:number;date:Date};
const columns:GridColumn<Row>[]=[
    {id:'id',header:'ID',width:100,getValue:r=>r.id},
    {id:'brand',header:'Бренд',width:140,getValue:r=>r.brand},
    {id:'price',header:'Цена',width:140,getValue:r=>r.price},
    {id:'date',header:'Дата',width:200,getValue:r=>r.date,renderCell:({row})=>row.date.toISOString().slice(0,10)},
];
const workerColumns:WorkerColumn<Row>[]=[
    {id:'id',field:'id'},{id:'brand',field:'brand'},{id:'price',field:'price'},{id:'date',field:'date'},
];
const getId=(row:Row)=>row.id;
const empty:Row[]=[];
function makeWorker(){
    const url=URL.createObjectURL(new Blob([DEMO_MODULAR_WORKER],{type:'text/javascript'}));
    try{return new Worker(url);}finally{URL.revokeObjectURL(url);}
}
export function WorkerDemo(){
    const [count,setCount]=useState(250000),[advanced,setAdvanced]=useState(false),[clicks,setClicks]=useState(0);
    const rows=useMemo(()=>Array.from({length:count},(_,i):Row=>({id:i+1,brand:i%2?'Beta':'Alpha',price:(i%1000)-500,date:new Date(Date.UTC(2026,0,i%28+1))})),[count]);
    const module=useWorkerModule({rows,columns:workerColumns,createWorker:makeWorker,pageSize:100,debounceMs:100});
    const modules=useMemo(()=>[...MiniModules,...(advanced?[AdvancedFilteringModule]:[]),module],[module,advanced]);
    return <section>
        <div className="demo-head"><div><h1>Обработка в Web Worker</h1><a href="?mini">← Модули</a></div>
        <div className="demo-controls">
            <label>Строки <select aria-label="Строки Worker" value={count} onChange={e=>setCount(Number(e.target.value))}>
                {[0,72,100000,250000,1000000].map(n=><option key={n}>{n}</option>)}
            </select></label>
            <label><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/>Расширенные фильтры</label>
            <button type="button" onClick={()=>setClicks(c=>c+1)}>Проверка отклика: {clicks}</button>
        </div></div>
        <Grid rows={empty} columns={columns} getRowId={getId} modules={modules} ariaLabel="Worker grid"/>
    </section>;
}
