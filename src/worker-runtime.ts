import { createWorkerPageReader, workerColumns } from './engine/modularWorker.js';
import type { ModularWorkerRequest, ModularWorkerResponse } from './engine/modularWorker.js';
import type { DataSourcePage, DataSourceRequest } from './engine/modularSource.js';

/** Explicitly install in a dedicated worker, never in the browser window. */
export function createWorkerMessageHandler<T extends object>(send:(response:ModularWorkerResponse<T>)=>void){
    let read:((query:DataSourceRequest)=>DataSourcePage<T>)|undefined;
    return (message:ModularWorkerRequest<T>)=>{
        const id=message?.kind==='query'?message.id:null;
        try{
            if(message?.kind==='init'){
                read=undefined;
                if(!Array.isArray(message.rows))throw new Error('Некорректный набор данных Worker.');
                read=createWorkerPageReader(message.rows,workerColumns<T>(message.columns));
                send({kind:'ready'});
            }else if(message?.kind==='query'&&id!==null&&Number.isSafeInteger(id)&&id>0){
                if(!read)throw new Error('Worker не инициализирован.');
                send({kind:'result',id,page:read(message.query)});
            }else throw new Error('Некорректное сообщение Worker.');
        }catch(error){
            send({kind:'error',id,message:error instanceof Error?error.message:'Ошибка Worker.'});
        }
    };
}

export function installWorkerRuntime<T extends object>(){
    const scope=globalThis as unknown as {
        document?:unknown;
        postMessage:(value:ModularWorkerResponse<T>)=>void;
        onmessage:((event:MessageEvent<ModularWorkerRequest<T>>)=>void)|null;
    };
    if(scope.document!==undefined||typeof scope.postMessage!=='function')throw new Error('WorkerRuntime предназначен для выделенного Web Worker.');
    const handle=createWorkerMessageHandler<T>(message=>scope.postMessage(message));
    scope.onmessage=event=>handle(event.data);
}
