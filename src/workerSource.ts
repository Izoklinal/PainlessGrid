import type { PageRequest, PageResult, PageSource } from './engine/source.js';

export interface WorkerPageRequest { id:number; query:PageRequest }
export type WorkerPageResponse<T> = {id:number; result:PageResult<T>} | {id:number; error:string};

/** Use a dedicated worker. Abort drops an obsolete result without terminating the worker. */
export function workerSource<T>(worker:Worker):PageSource<T> {
    let sequence=0;
    return (query,signal)=>new Promise((resolve,reject)=>{
        const id=++sequence;
        const clean=()=>{
            worker.removeEventListener('message',message);
            worker.removeEventListener('error',error);
            worker.removeEventListener('messageerror',error);
            signal.removeEventListener('abort',cancel);
        };
        const message=(e:MessageEvent<WorkerPageResponse<T>>)=>{
            if(e.data?.id!==id) return;
            clean();
            if('error' in e.data) reject(new Error(e.data.error)); else resolve(e.data.result);
        };
        const error=()=>{clean();reject(new Error('Ошибка обработки в Web Worker.'));};
        const cancel=()=>{clean();reject(new DOMException('Запрос отменён','AbortError'));};
        if(signal.aborted) {cancel();return;}
        worker.addEventListener('message',message);
        worker.addEventListener('error',error);
        worker.addEventListener('messageerror',error);
        signal.addEventListener('abort',cancel,{once:true});
        try { worker.postMessage({id,query}); }
        catch(e) {clean();reject(e);}
    });
}
