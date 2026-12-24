import { versionedPreset } from '../modular/presetContract.js';
import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { FormatRule, ValueFormat } from '../gridModel.js';
import type { GridMenuTarget, ModuleContext, InteractionContext } from '../modular/types.js';
import { createFormatter } from '../engine/columns.js';
import { compilePaint, defaultRule } from '../engine/format.js';
import { emptyFormatting, formattingKinds, formattingOperators, readFormattingState, replaceFormatting } from '../engine/formatting.js';
import type { ColumnFormatting, FormattingState } from '../engine/formatting.js';
import './formatting.css';

export type { ColumnFormatting, FormattingState } from '../engine/formatting.js';
export type { FormatRule, ValueFormat } from '../gridModel.js';
export { readFormattingState, emptyFormatting, replaceFormatting } from '../engine/formatting.js';

export interface FormattingOptions {
    /** Permit programmatic state without a settings host. */
    headless?:boolean;
    initialState?: FormattingState;
    state?: FormattingState;
    onChange?: (state:FormattingState)=>void;
    storageKey?: string;
    onStorageError?: (error:unknown)=>void;
}
const formats:Record<ValueFormat,string>={number:'Число',rubles:'Рубли',percent:'Проценты (10 → 10 %)',date:'Дата'};
const eligible=<T,P>(ctx:ModuleContext<T,P>)=>ctx.columns.filter(c=>c.getValue);
function FormattingPanel<T,P>({ctx,state,change}:{ctx:ModuleContext<T,P>;state:FormattingState;change:(next:FormattingState)=>void}){
    const [id,setId]=useState(''),[query,setQuery]=useState('');
    const columns=eligible(ctx),shown=columns.filter(c=>(c.label+' '+(c.category??'')).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    const selected=shown.find(c=>c.id===id)??shown[0];
    const entry=state.columns.find(c=>c.columnId===selected?.id)??{columnId:selected?.id??''};
    const save=(next:ColumnFormatting)=>change(replaceFormatting(state,next));
    const rules=entry.rules??[];
    const edit=(index:number,patch:Partial<FormatRule>)=>save({...entry,rules:rules.map((r,i)=>i===index?{...r,...patch}:r)});
    return <div className="pg__format-panel">
        <h3>Оформление колонки</h3>
        <input type="search" aria-label="Поиск колонок оформления" placeholder="Поиск по названию или категории" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Колонка оформления" value={selected?.id??''} onChange={e=>setId(e.target.value)}>
            {!selected&&<option value="">Нет колонок</option>}
            {shown.map(c=><option key={c.id} value={c.id}>{c.label}{c.hidden?' (скрыта)':''}{state.columns.some(f=>f.columnId===c.id)?' •':''}</option>)}
        </select>
        {selected&&<>
            <div className="pg__format-fields">
                {(['background','color'] as const).map(key=><label key={key} className="pg__format-field">{key==='background'?'Цвет фона':'Цвет текста'}
                    <div className="pg__format-line"><input type="color" aria-label={key==='background'?'Цвет фона':'Цвет текста'} value={entry[key]??(key==='background'?'#dbeafe':'#172554')} onChange={e=>save({...entry,[key]:e.target.value})}/>
                        <button type="button" disabled={!entry[key]} onClick={()=>{const next={...entry};delete next[key];save(next);}}>Сброс</button></div>
                </label>)}
                <label className="pg__format-field">Формат значения<select value={entry.format??''} onChange={e=>{const next={...entry};if(e.target.value)next.format=e.target.value as ValueFormat;else delete next.format;save(next);}}>
                    <option value="">Исходный вид</option>{Object.entries(formats).map(([v,label])=><option key={v} value={v}>{label}</option>)}
                </select></label>
                {entry.format&&entry.format!=='date'&&<label className="pg__format-field">Знаков после запятой<select value={entry.decimals??2} onChange={e=>save({...entry,decimals:Number(e.target.value)})}>{Array.from({length:9},(_,i)=><option key={i}>{i}</option>)}</select></label>}
            </div>
            <h3>Условное форматирование</h3>
            {rules.map((r,i)=>{
                const empty=r.operator==='empty'||r.operator==='notEmpty',compare=!empty&&r.operator!=='between'&&r.operator!=='contains';
                return <section className="pg__format-rule" key={i}>
                    <div className="pg__format-line">
                        <select aria-label={'Вид правила '+(i+1)} value={r.kind} onChange={e=>{const kind=e.target.value as FormatRule['kind'];edit(i,{kind,...((kind==='top'||kind==='bottom')&&Number(r.value)<1?{value:'10'}:{})});}}>
                            {Object.entries(formattingKinds).map(([v,label])=><option key={v} value={v}>{label}</option>)}
                        </select>
                        <button type="button" className="pg__format-square" aria-label={'Удалить правило '+(i+1)} onClick={()=>save({...entry,rules:rules.filter((_,j)=>i!==j)})}>×</button>
                    </div>
                    {r.kind==='condition'&&<>
                        <div className="pg__format-line"><select aria-label={'Оператор '+(i+1)} value={r.operator} onChange={e=>edit(i,{operator:e.target.value as FormatRule['operator'],compareTo:''})}>
                            {Object.entries(formattingOperators).map(([v,label])=><option key={v} value={v}>{label}</option>)}
                        </select>
                        {compare&&<select aria-label={'С чем сравнить '+(i+1)} value={r.compareTo??''} onChange={e=>edit(i,{compareTo:e.target.value})}>
                            <option value="">Со значением</option>{columns.filter(c=>c.id!==selected.id).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
                        </select>}</div>
                        {!empty&&!r.compareTo&&<div className="pg__format-line"><input aria-label={'Порог '+(i+1)} value={r.value} onChange={e=>edit(i,{value:e.target.value})}/>
                            {r.operator==='between'&&<input aria-label={'Верхний порог '+(i+1)} value={r.second??''} onChange={e=>edit(i,{second:e.target.value})}/>}</div>}
                    </>}
                    {(r.kind==='top'||r.kind==='bottom')&&<label className="pg__format-field">Количество значений<input type="number" min={1} value={r.value} onChange={e=>edit(i,{value:e.target.value})}/></label>}
                    <div className="pg__format-line">
                        {r.kind!=='bar'&&<select aria-label={'Применить к '+(i+1)} value={r.target} onChange={e=>edit(i,{target:e.target.value as FormatRule['target']})}><option value="background">Фон</option><option value="text">Текст</option></select>}
                        {['bar','scale','zero'].includes(r.kind)&&<label className="pg__format-color">{r.kind==='scale'?'Мин.':'Минус'}<input type="color" value={r.lowColor} onChange={e=>edit(i,{lowColor:e.target.value})}/></label>}
                        <label className="pg__format-color">{r.kind==='scale'?'Макс.':['zero','bar'].includes(r.kind)?'Плюс':'Цвет'}<input type="color" value={r.color} onChange={e=>edit(i,{color:e.target.value})}/></label>
                    </div>
                </section>;
            })}
            <button type="button" onClick={()=>save({...entry,rules:[...rules,defaultRule()]})}>+ Правило</button>
            <button type="button" disabled={!state.columns.some(c=>c.columnId===selected.id)} onClick={()=>save({columnId:selected.id})}>Сбросить оформление колонки</button>
        </>}
        <button type="button" disabled={!state.columns.length} onClick={()=>change(emptyFormatting)}>Сбросить всё оформление</button>
    </div>;
}
export function createFormattingModule(options:FormattingOptions={}){
    let fallback=options.initialState?readFormattingState(options.initialState):emptyFormatting;
    const controlled=options.state!==undefined?readFormattingState(options.state):undefined;
    if(options.storageKey&&controlled===undefined)try{const saved=typeof localStorage!=='undefined'?localStorage.getItem(options.storageKey):null;if(saved)fallback=readFormattingState(JSON.parse(saved));}catch{/* invalid/unavailable storage */}
    const read=<T,P>(ctx:ModuleContext<T,P>)=>controlled??ctx.getState(fallback);
    const change=<T,P>(ctx:ModuleContext<T,P>,next:FormattingState)=>{
        if(controlled===undefined){
            ctx.updateState(fallback,()=>next);
            if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(error){options.onStorageError?.(error);}
        }
        options.onChange?.(next);
    };
    return Object.freeze({
        preset<T,P>(ctx:InteractionContext<T,P>){return versionedPreset(read(ctx),readFormattingState,next=>change(ctx,next),controlled!==undefined&&!options.onChange);},
        id:'formatting',
        requiresUI: ['settings'] as const,
        headless: options.headless===true,
        optional: ['context-menu','analytics'] as const,
        decorateColumns<T,P>(ctx:ModuleContext<T,P>){
            const state=read(ctx);
            if(!state.columns.length)return ctx.columns;
            const byId=new Map(state.columns.map(c=>[c.columnId,c]));
            return ctx.columns.map(column=>{
                const override=byId.get(column.id);
                if(!override||!column.getValue)return column;
                // Compile only once per query/decorate phase; never aggregate per cell or scroll.
                const formatter=createFormatter(override);
                const paint=column.hidden?undefined:compilePaint(column,override.rules??[],ctx.columns,()=>ctx.rows);
                return {...column,
                    ...(formatter?{formatValue:formatter,renderCell:(cell:import('../types.js').CellContext<T,P>)=>formatter(column.getValue!(cell.row))}:{}),
                    headerProps:{...column.headerProps,style:{...column.headerProps?.style,...(override.background?{backgroundColor:override.background}:{}),...(override.color?{color:override.color}:{})}},
                    cellProps:(cell:import('../types.js').CellContext<T,P>)=>{
                        const props=column.cellProps?.(cell)??{},p=paint?.(cell.row);
                        const bg=p?.backgroundColor??override.background,color=p?.color??override.color;
                        return {...props,className:[props.className,bg&&'pg__format-bg',color&&'pg__format-text',p?.bar&&'pg__format-bar'].filter(Boolean).join(' '),
                            style:{...props.style,...(bg?{'--pg-format-bg':bg}:{}),...(color?{'--pg-format-color':color}:{}),...(p?.bar?{'--pg-format-bar':p.bar}:{})} as CSSProperties};
                    },
                };
            });
        },
        settingsTabs<T,P>(ctx:InteractionContext<T,P>){return [{id:'format',label:'Оформление',render:()=> <FormattingPanel ctx={ctx} state={read(ctx)} change={next=>change(ctx,next)}/>}];},
        contextMenuItems<T,P>(ctx:InteractionContext<T,P>,target:GridMenuTarget){
            const state=read(ctx),col=target.kind==='table'?undefined:eligible(ctx).find(c=>c.id===target.columnId);
            return [...(col?[{id:'clear-one',group:'Оформление',label:'Сбросить оформление колонки',disabled:!state.columns.some(c=>c.columnId===col.id),run:()=>change(ctx,replaceFormatting(state,{columnId:col.id}))}]:[]),
                {id:'clear',group:'Оформление',label:'Сбросить всё оформление',disabled:!state.columns.length,run:()=>change(ctx,emptyFormatting)}];
        },
    });
}
export const FormattingModule=createFormattingModule();
