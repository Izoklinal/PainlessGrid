import { localPageReader } from '../src/core.js';
import type { WorkerPageRequest,WorkerPageResponse } from '../src/workerSource.js';
import { makeRows } from './products.js';
import type { Product } from './products.js';

const fields = ['id','title','brand','category','units','turnover','profit','spend','price','seller'] as const;
const read = localPageReader(makeRows(100000), fields.map(id => ({id,width:100,getValue:(row:Product)=>row[id]})));
self.onmessage = ({ data }:MessageEvent<WorkerPageRequest>)=>{
    const {id,query}=data;
    let message:WorkerPageResponse<Product>;
    try { message={id,result:read(query)}; }
    catch (e) { message={id,error:(e as Error).message}; }
    self.postMessage(message);
};
