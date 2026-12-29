import { validateDataSourcePage } from './engine/modularSource.js';
import type { DataSource, DataSourcePage, DataSourceRequest } from './engine/modularSource.js';
import type { WorkerColumn, ModularWorkerRequest, ModularWorkerResponse } from './engine/modularWorker.js';
export type { WorkerColumn, ModularWorkerRequest, ModularWorkerResponse } from './engine/modularWorker.js';

export interface WorkerSourceOptions<T extends object>{
    rows:readonly T[];
    columns:readonly WorkerColumn<T>[];
    createWorker:()=>Worker;
    /** Maximum time for initialization/one executing query; 0 disables timeout. */
    timeoutMs?:number;
}
export interface WorkerDataSource<T>{
    source:DataSource<T>;
    /** Terminates the current worker and rejects outstanding work. Next request starts a new worker. */
    dispose():void;
}
type Job<T>={
    id:number;query:DataSourceRequest;signal:AbortSignal;
    resolve:(page:DataSourcePage<T>)=>void;reject:(error:unknown)=>void;
    cancel:()=>void;settled:boolean;
};
const aborted=()=>new DOMException('Запрос отменён','AbortError');

/** One dedicated worker per source. Only one executing job and the newest queued job
 * are retained. The worker's CPU-bound synchronous sort is not interruptible. */
export function createWorkerDataSource<T extends object>(options:WorkerSourceOptions<T>):WorkerDataSource<T>{
    const timeout=options.timeoutMs??30000;
    if(!Number.isFinite(timeout)||timeout<0)throw new Error('Некорректный timeout Worker.');
    let worker:Worker|undefined,ready=false,sequence=0;
    let active:Job<T>|undefined,queued:Job<T>|undefined,timer:ReturnType<typeof setTimeout>|undefined;
    function settle(job:Job<T>,error?:unknown,page?:DataSourcePage<T>){
        if(job.settled)return;
        job.settled=true;
        job.signal.removeEventListener('abort',job.cancel);
        if(page)job.resolve(page);else job.reject(error);
    }
    function clearTimer(){clearTimeout(timer);timer=undefined;}
    function reset(error:unknown){
        clearTimer();
        const previous=worker;worker=undefined;ready=false;
        previous?.terminate();
        if(active)settle(active,error);
        if(queued)settle(queued,error);
        active=queued=undefined;
    }
    function arm(){
        clearTimer();
        if(timeout)timer=setTimeout(()=>reset(new Error('Превышено время ожидания Worker.')),timeout);
    }
    function pump(){
        if(!worker||!ready||active||!queued)return;
        active=queued;queued=undefined;
        try{
            const request:ModularWorkerRequest<T>={kind:'query',id:active.id,query:active.query};
            arm();worker.postMessage(request);
        }catch(error){reset(error);}
    }
    function start(){
        try{
            const instance=options.createWorker();
            worker=instance;ready=false;
            instance.addEventListener('message',(event:MessageEvent<ModularWorkerResponse<T>>)=>{
                if(worker!==instance)return;
                const m=event.data;
                if(!m||typeof m!=='object'){reset(new Error('Некорректный ответ Worker.'));return;}
                if(m.kind==='ready'&&!ready){
                    clearTimer();ready=true;pump();return;
                }
                if(m.kind==='error'&&m.id===null){reset(new Error(m.message));return;}
                if(!active||!('id' in m)||m.id!==active.id)return;
                const done=active;active=undefined;clearTimer();
                if(m.kind==='result'){
                    try{settle(done,undefined,validateDataSourcePage(m.page,done.query));}
                    catch(error){settle(done,error);}
                }else if(m.kind==='error')settle(done,new Error(m.message));
                else settle(done,new Error('Некорректный ответ Worker.'));
                pump();
            });
            const failure=()=>{if(worker===instance)reset(new Error('Ошибка Web Worker.'));};
            instance.addEventListener('error',failure);
            instance.addEventListener('messageerror',failure);
            const init:ModularWorkerRequest<T>={kind:'init',rows:options.rows,columns:options.columns};
            arm();instance.postMessage(init);
        }catch(error){reset(error);}
    }
    const source:DataSource<T>=(query,signal)=>new Promise((resolve,reject)=>{
        if(signal.aborted){reject(aborted());return;}
        if(queued)settle(queued,aborted());
        if(active)settle(active,aborted());
        const job:Job<T>={id:++sequence,query,signal,resolve,reject,settled:false,cancel:()=>{
            if(queued===job)queued=undefined;
            settle(job,aborted());
        }};
        signal.addEventListener('abort',job.cancel,{once:true});
        queued=job;
        if(!worker)start();
        else pump();
    });
    return {source,dispose:()=>reset(aborted())};
}

