import { compileFormulas } from './formulas.js';
import { mergeFormulaDefinitions, readFormulaSchema } from './formulaSchema.js';
import type { DataColumn, FormulaDefinition, GridValue } from '../gridModel.js';
import { columnTotals } from '../gridModel.js';

export interface FormulaState { version:1; columns:FormulaDefinition[] }
export const emptyFormulas:FormulaState={version:1,columns:[]};
/** Strict, atomic validation for arbitrary persisted/published JSON. */
export function readFormulaState(raw:unknown):FormulaState {
    const state=readFormulaSchema(raw);
    if(state.columns.some(f=>f.id.startsWith('__pg_')))throw new Error('Зарезервированный ID колонки.');
    return state;
}
export function compileModularFormulas<T>(source:readonly DataColumn<T>[],local:readonly FormulaDefinition[],managed:readonly FormulaDefinition[]){
    const ids=new Set(managed.map(f=>f.id));
    const definitions=mergeFormulaDefinitions(local,managed);
    const reserved=definitions.filter(f=>f.id.startsWith('__pg_'));
    const compiled=compileFormulas(source,definitions.filter(f=>!f.id.startsWith('__pg_')),ids);
    for(const f of reserved)compiled.errors.set(f.id,'Зарезервированный ID колонки.');
    return compiled;
}
export function previewModularFormula<T>(source:readonly DataColumn<T>[],rows:readonly T[],local:readonly FormulaDefinition[],managed:readonly FormulaDefinition[],id:string){
    const compiled=compileModularFormulas(source,local,managed);
    const c=compiled.computed.find(c=>c.id===id), error=compiled.errors.get(id);
    if(error||!c)return {error:error??'Колонка недоступна.',samples:[] as GridValue[],count:rows.length};
    const column={...c,width:c.width??140,aggregate:c.aggregate??(c.valueType&&c.valueType!=='number'?false as const:'sum' as const)};
    return {samples:rows.slice(0,5).map(c.getValue),count:rows.length,total:columnTotals(rows,[column],{},[...source,...compiled.computed.map(x=>({...x,width:x.width??140}))]).get(id)};
}
