import { useEffect, useMemo } from 'react';
import { createDataSourceModule } from './data-source.js';
import type { DataSourceOptions } from './data-source.js';
import type { GridModule } from '../modular/types.js';
import { createWorkerDataSource } from '../workerDataSource.js';
import type { WorkerSourceOptions } from '../workerDataSource.js';
export * from '../workerDataSource.js';

export interface WorkerModuleOptions<T extends object> extends WorkerSourceOptions<T>,Omit<DataSourceOptions<T>,'source'|'sourceLabel'>{}
/** Owns the worker lifecycle. Uses the data-source slot; do not install both providers. */
export function useWorkerModule<T extends object,P=undefined>(options:WorkerModuleOptions<T>):GridModule<T,P>{
    const {rows,columns,createWorker,timeoutMs,pageSize,pageSizes,debounceMs,revision}=options;
    const controller=useMemo(()=>createWorkerDataSource({rows,columns,createWorker,...(timeoutMs!==undefined?{timeoutMs}:{})}),[rows,columns,createWorker,timeoutMs]);
    useEffect(()=>()=>controller.dispose(),[controller]);
    return useMemo(()=>createDataSourceModule<T,P>({
        source:controller.source,sourceLabel:'Web Worker',
        ...(pageSize!==undefined?{pageSize}:{}),...(pageSizes!==undefined?{pageSizes}:{}),
        ...(debounceMs!==undefined?{debounceMs}:{}),...(revision!==undefined?{revision}:{}),
    }),[controller,pageSize,pageSizes,debounceMs,revision]);
}
