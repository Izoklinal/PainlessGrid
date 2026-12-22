import { useEffect, useState } from 'react';
import { readFormulaSchema } from './engine/formulaSchema.js';
import type { FormulaSchema, FormulaSchemaSource } from './engine/formulaSchema.js';
/** Keep last valid schema on transient errors; ignore aborted or outdated requests.
 * Change the key on grid/account changes; keep source stable with useCallback. */
export function useFormulaSchema(source: FormulaSchemaSource | undefined, key: string) {
    const [snapshot,setSnapshot]=useState<{key:string;source:FormulaSchemaSource|undefined;schema?:FormulaSchema;error:string;loading:boolean}>({
        key,source,error:'',loading:Boolean(source),
    });
    const [revision,setRevision]=useState(0);
    useEffect(()=>{
        const controller=new AbortController();
        setSnapshot(previous=>({key,source,error:'',loading:Boolean(source),
            ...(source&&previous.key===key&&previous.source===source&&previous.schema?{schema:previous.schema}:{})}));
        if(source)Promise.resolve().then(()=>source(controller.signal)).then(readFormulaSchema).then(schema=>{
            if(!controller.signal.aborted)setSnapshot({key,source,schema,error:'',loading:false});
        }).catch(error=>{
            if(!controller.signal.aborted)setSnapshot(previous=>({...previous,key,source,error:error instanceof Error?error.message:'Ошибка загрузки схемы',loading:false}));
        });
        return ()=>controller.abort();
    },[source,key,revision]);
    const current=snapshot.key===key&&snapshot.source===source;
    return {schema:current?snapshot.schema:undefined,error:current?snapshot.error:'',loading:current?snapshot.loading:Boolean(source),
        reload:()=>setRevision(n=>n+1)};
}
