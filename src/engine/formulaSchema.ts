import { readFormulaDefinition } from '../gridModel.js';
import type { FormulaDefinition } from '../gridModel.js';

export interface FormulaSchema {
    version: 1;
    columns: FormulaDefinition[];
}
export type FormulaSchemaSource = (signal: AbortSignal) => Promise<unknown>;
/** A complete schema is validated atomically; an invalid payload never replaces the existing schema. */
export function readFormulaSchema(raw: unknown): FormulaSchema {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Неверная схема колонок.');
    const {version,columns}=raw as Record<string,unknown>;
    if(version!==1||!Array.isArray(columns)||columns.length>500)throw new Error('Неверная версия или размер схемы колонок.');
    const seen=new Set<string>();
    const definitions=columns.map(value=>{
        const f=readFormulaDefinition(value);
        if(seen.has(f.id))throw new Error('Повторяющийся ID формулы: '+f.id);
        seen.add(f.id);return f;
    });
    return {version:1,columns:definitions};
}
/** Published columns own their IDs. Personal presets cannot shadow them. */
export function mergeFormulaDefinitions(local:readonly FormulaDefinition[] = [], managed:readonly FormulaDefinition[] = []): FormulaDefinition[] {
    const ids=new Set(managed.map(f=>f.id));
    return [...managed,...local.filter(f=>!ids.has(f.id))];
}
