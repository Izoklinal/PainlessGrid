import { versionedPreset } from '../modular/presetContract.js';
import { useMemo, useState } from 'react';
import { FormulaEditor } from '../FormulaEditor.js';
import { useFormulaSchema } from '../useFormulaSchema.js';
import { mergeFormulaDefinitions, readFormulaSchema } from '../engine/formulaSchema.js';
import type { FormulaSchemaSource } from '../engine/formulaSchema.js';
import { compileModularFormulas, emptyFormulas, previewModularFormula, readFormulaState } from '../engine/modularFormulas.js';
import type { FormulaState } from '../engine/modularFormulas.js';
import { parseFormula } from '../engine/formulas.js';
import { readFormulaDefinition } from '../gridModel.js';
import type { FormulaDefinition, FormulaValueType, GridValue } from '../gridModel.js';
import { createFormatter } from '../engine/columns.js';
import { valueText } from '../engine/values.js';
import type { InteractionContext, ModuleContext, ResolvedGridColumn } from '../modular/types.js';
import './formulas.css';

export { readFormulaState, emptyFormulas, readFormulaSchema, useFormulaSchema, compileModularFormulas };
export type { FormulaState, FormulaDefinition, FormulaSchemaSource };
const EMPTY:readonly FormulaDefinition[]=[];
const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:4});
const display=(v:GridValue)=>v==null?'—':typeof v==='number'?number.format(v):valueText(v);
interface SchemaStatus { loading:boolean;error:string;reload:()=>void }
export interface FormulaOptions {
    headless?:boolean;
    initialState?:FormulaState;
    state?:FormulaState;
    onChange?:(state:FormulaState)=>void;
    storageKey?:string;
    onStorageError?:(error:unknown)=>void;
    managedFormulas?:readonly FormulaDefinition[];
}
function newId(){return 'calc:'+Date.now().toString(36)+':'+Math.random().toString(36).slice(2,10);}
function FormulaPanel<T,P>({ctx,state,managed,change,status}:{ctx:InteractionContext<T,P>;state:FormulaState;managed:readonly FormulaDefinition[];change:(s:FormulaState)=>void;status?:SchemaStatus|undefined}){
    const [target,setTarget]=useState<string|null>(null);
    const [draftId,setDraftId]=useState(newId);
    const [label,setLabel]=useState(''),[expression,setExpression]=useState(''),[total,setTotal]=useState('');
    const [type,setType]=useState<FormulaValueType>('number');
    const [category,setCategory]=useState('');
    const [message,setMessage]=useState('');
    const [preview,setPreview]=useState<{rows:readonly T[];result:ReturnType<typeof previewModularFormula<T>>}|null>(null);
    const all=mergeFormulaDefinitions(state.columns,managed), ids=new Set(managed.map(f=>f.id));
    const input=ctx.inputColumns;
    const existing=useMemo(()=>compileModularFormulas(input,state.columns,managed),[input,state.columns,managed]);
    const id=target??draftId;
    const source=ctx.sourceColumns.filter(c=>c.getValue).map(c=>({id:c.id,label:c.label??c.id}));
    function select(f?:FormulaDefinition){
        setTarget(f?.id??null);setDraftId(newId());setLabel(f?.label??'');setExpression(f?.expression??'');setTotal(f?.totalExpression??'');
        setType(f?.valueType??'number');setCategory(f?.category??'');setMessage('');setPreview(null);
    }
    const proposed=useMemo(()=>{
        if(!label.trim()||!expression.trim())return {error:'',columns:null};
        try{
            if(ids.has(id)||input.some(c=>c.id===id)||(!target&&all.some(c=>c.id===id)))throw new Error('ID колонки уже используется.');
            const f=readFormulaDefinition({...state.columns.find(c=>c.id===id),id,label,expression,totalExpression:total,category,valueType:type});
            const columns=target?state.columns.map(c=>c.id===id?f:c):[...state.columns,f];
            const next=readFormulaState({version:1,columns});
            const result=compileModularFormulas(input,next.columns,managed);
            const error=result.errors.get(id)??[...result.errors].find(([key,msg])=>existing.errors.get(key)!==msg)?.[1]??'';
            return {error,columns:next.columns};
        }catch(e){return {error:(e as Error).message,columns:null};}
    // All values below are derived from these stable schema inputs and draft values.
    },[input,managed,state.columns,id,target,label,expression,total,category,type,existing]);
    function remove(f:FormulaDefinition){
        if(ids.has(f.id))return;
        if(all.some(c=>{try{return c.id!==f.id&&(parseFormula(c.expression).references.includes(f.id)||!!(c.totalExpression&&parseFormula(c.totalExpression,'total').references.includes(f.id)));}catch{return false;}})){
            setMessage('На эту колонку ссылается другая формула. Сначала измените её.');return;
        }
        change({version:1,columns:state.columns.filter(c=>c.id!==f.id)});select();
    }
    function download(){
        try{
            if(existing.errors.size)throw new Error('Исправьте ошибки формул перед выгрузкой.');
            const schema=readFormulaState({version:1,columns:all});
            const url=URL.createObjectURL(new Blob([JSON.stringify(schema,null,2)],{type:'application/json'}));
            const a=document.createElement('a');a.href=url;a.download='formula-schema.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
        }catch(e){setMessage((e as Error).message);}
    }
    const resetPreview=()=>{setPreview(null);setMessage('');};
    const valid=!!proposed.columns&&!proposed.error;
    return <div className="pg__settings-fields pg__formula-panel">
        <h3>Вычисляемые колонки</h3>
        {status&&<div className="pg__formula-actions"><button type="button" onClick={status.reload} disabled={status.loading}>Обновить схему</button>{status.loading&&<span>Загрузка…</span>}{status.error&&<span role="alert">{status.error}</span>}</div>}
        <button type="button" disabled={!all.length} onClick={download}>Скачать схему формул</button>
        {all.map(f=><div className="pg__formula-item" key={f.id}>
            <div><button type="button" className="pg__formula-name" disabled={ids.has(f.id)} onClick={()=>select(f)}>{f.label}</button>
                <small>{f.id} · {f.expression}</small>{f.totalExpression&&<small>Σ {f.totalExpression}</small>}
                {ids.has(f.id)&&<small>Общая · только чтение</small>}{existing.errors.has(f.id)&&<small role="alert">{existing.errors.get(f.id)}</small>}
            </div>
            {!ids.has(f.id)&&<button type="button" aria-label={'Удалить '+f.label} onClick={()=>remove(f)}>×</button>}
        </div>)}
        <h3>{target?'Изменить формулу':'Новая формула'}</h3>
        <label className="pg__settings-field">Название колонки<input value={label} maxLength={200} onChange={e=>{setLabel(e.target.value);resetPreview();}}/></label>
        <label className="pg__settings-field">Категория<input value={category} maxLength={200} placeholder="Формулы" onChange={e=>{setCategory(e.target.value);resetPreview();}}/></label>
        <label className="pg__settings-field">Тип результата<select value={type} onChange={e=>{setType(e.target.value as FormulaValueType);resetPreview();}}>
            <option value="number">Число</option><option value="text">Текст</option><option value="boolean">Логический</option><option value="auto">Авто</option>
        </select></label>
        <label className="pg__settings-field">Вставить ссылку<select value="" onChange={e=>{if(e.target.value){setExpression(expression+'['+e.target.value+']');resetPreview();}}}>
            <option value="">Выберите колонку…</option>{source.filter(c=>c.id!==id&&!c.id.includes(']')).map(c=><option key={c.id} value={c.id}>{c.label} [{c.id}]</option>)}</select></label>
        <FormulaEditor prefix="pg" label="Выражение" value={expression} columns={source.filter(c=>c.id!==id)} placeholder="[price] * 0,8" onChange={v=>{setExpression(v);resetPreview();}}/>
        <FormulaEditor prefix="pg" label="Формула итогов (необязательно)" value={total} total columns={[...source.filter(c=>c.id!==id),{id,label:label||id}]} placeholder="SUM([price])" onChange={v=>{setTotal(v);resetPreview();}}/>
        <small>Ctrl + пробел — подсказки. Аргументы через ;. Формула итогов вычисляется по исходным наблюдениям.</small>
        {proposed.error&&<span role="alert">{proposed.error}</span>}
        <button type="button" disabled={!valid} onClick={()=>setPreview({rows:ctx.rows,result:previewModularFormula(input,ctx.rows,proposed.columns!,managed,id)})}>Предпросмотр на данных</button>
        {preview&&preview.rows===ctx.rows&&<div className="pg__formula-preview" role="status">{preview.result.error??<><strong>Предпросмотр · строк: {preview.result.count}</strong><div>Первые значения: {preview.result.samples.map(display).join(' · ')||'—'}</div><div>Итог: {display(preview.result.total)}</div></>}</div>}
        {message&&<span role="alert">{message}</span>}
        <div className="pg__formula-actions"><button type="button" disabled={!valid} onClick={()=>{change({version:1,columns:proposed.columns!});select();}}>{target?'Сохранить формулу':'Добавить колонку'}</button>
            {target&&<button type="button" onClick={()=>select()}>Отмена</button>}</div>
    </div>;
}
export function createFormulaModule(options:FormulaOptions={},status?:SchemaStatus){
    let fallback=options.initialState?readFormulaState(options.initialState):emptyFormulas;
    const controlled=options.state!==undefined?readFormulaState(options.state):undefined;
    const managed=options.managedFormulas?readFormulaSchema({version:1,columns:options.managedFormulas}).columns:EMPTY;
    if(options.storageKey&&controlled===undefined)try{const saved=typeof localStorage==='undefined'?null:localStorage.getItem(options.storageKey);if(saved)fallback=readFormulaState(JSON.parse(saved));}catch{/* defaults */}
    const read=<T,P>(ctx:ModuleContext<T,P>)=>controlled??ctx.getState(fallback);
    function change<T,P>(ctx:ModuleContext<T,P>,next:FormulaState){
        if(controlled===undefined){ctx.updateState(fallback,()=>next);if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(e){options.onStorageError?.(e);}}
        options.onChange?.(next);
    }
    return Object.freeze({
        preset<T,P>(ctx:InteractionContext<T,P>){return versionedPreset(read(ctx),readFormulaState,next=>change(ctx,next),controlled!==undefined&&!options.onChange);},
        id:'formulas',requiresUI:['settings'] as const,headless:options.headless===true,
        optional:['analytics','sorting','filtering','advanced-filtering','column-layout','formatting','excel','editing','clipboard'] as const,
        deriveColumns<T,P>(ctx:ModuleContext<T,P>):readonly ResolvedGridColumn<T,P>[]{
            const compiled=compileModularFormulas(ctx.columns,read(ctx).columns,managed);
            if(!compiled.computed.length)return ctx.columns;
            return [...ctx.columns,...compiled.computed.map((c):ResolvedGridColumn<T,P>=>{
                const format=createFormatter(c)??display;
                return {...c,header:c.label,width:c.width??140,category:c.category??'Формулы',align:c.valueType==='text'||c.valueType==='boolean'?'left':'right',
                    aggregate:c.aggregate??(c.valueType&&c.valueType!=='number'?false:'sum'),formatValue:format,renderCell:({row})=>format(c.getValue(row))};
            })];
        },
        settingsTabs<T,P>(ctx:InteractionContext<T,P>){return [{id:'formulas',label:'Формулы',render:()=> <FormulaPanel ctx={ctx} state={read(ctx)} managed={managed} change={s=>change(ctx,s)} status={status}/>}];},
        ...(status?{renderStatus:()=>status.error?<span role="alert">Схема формул: {status.error}</span>:status.loading?<span>Загрузка формул…</span>:null}:{}),
    });
}
export const FormulaModule=/* @__PURE__ */ createFormulaModule();
/** Async schemas are loaded by a React hook, not during the pure query phase. */
export function useFormulaModule(options:FormulaOptions&{schemaSource?:FormulaSchemaSource;schemaKey?:string}){
    const {schemaSource,schemaKey='default',...rest}=options;
    const schema=useFormulaSchema(schemaSource,schemaKey);
    // Keep the module definition stable when the caller provides stable options.
    return useMemo(()=>createFormulaModule({...rest,managedFormulas:schemaSource?(schema.schema?.columns??EMPTY):(rest.managedFormulas??EMPTY)},schemaSource?{loading:schema.loading,error:schema.error,reload:schema.reload}:undefined),
        [schemaSource,schema.schema,schema.loading,schema.error,rest.headless,rest.state,rest.initialState,rest.storageKey,rest.onChange,rest.onStorageError,rest.managedFormulas]);
}
