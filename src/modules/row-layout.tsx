import { useState } from 'react';
import { versionedPreset } from '../modular/presetContract.js';
import type { GridModule, InteractionContext, ModuleContext } from '../modular/types.js';
import type { RowId } from '../types.js';
import { partitionPinnedRows } from '../model.js';
import type { RowPinSide } from '../model.js';
import { clampRowHeight, composeRowLayout, emptyRowLayout, expandableIds, readRowLayoutState, rowPins, MIN_ROW_HEIGHT, MAX_ROW_HEIGHT } from '../engine/modularRowLayout.js';
import type { RowLayoutState } from '../engine/modularRowLayout.js';
import './row-layout.css';
export { emptyRowLayout, readRowLayoutState };
export type { RowLayoutState, RowPinSide };

const EXPANDER='__pg_row_expander__';
export interface RowLayoutOptions<T> {
    headless?:boolean;
    getChildren?:(row:T)=>readonly T[]|undefined;
    /** Optional host measurement of custom content. */
    getAutoRowHeight?:(row:T, columns:readonly {id:string;width:number}[])=>number;
    initialState?:Partial<RowLayoutState>;
    state?:RowLayoutState;
    storageKey?:string;
    onChange?:(state:RowLayoutState)=>void;
    onStorageError?:(error:unknown)=>void;
}
function HeightField({value,change}:{value:number;change:(n:number)=>void}){
    const [draft,setDraft]=useState(String(value));
    return <form className="pg__row-height-field" onSubmit={e=>{e.preventDefault();const n=Number(draft);if(Number.isFinite(n))change(clampRowHeight(n));}}>
        <input aria-label="Высота выбранной строки" type="number" min={MIN_ROW_HEIGHT} max={MAX_ROW_HEIGHT} required value={draft} onChange={e=>setDraft(e.target.value)}/>
        <button type="submit">Применить высоту</button>
    </form>;
}
export function createRowLayoutModule<T=unknown,P=undefined>(options:RowLayoutOptions<T>={}):GridModule<T,P>{
    let fallback=readRowLayoutState({...emptyRowLayout,...options.initialState});
    if(options.storageKey)try{const saved=typeof localStorage==='undefined'?null:localStorage.getItem(options.storageKey);if(saved)fallback=readRowLayoutState(JSON.parse(saved));}catch(e){options.onStorageError?.(e);}
    const read=(ctx:ModuleContext<T,P>)=>options.state??ctx.getState(fallback);
    const change=(ctx:ModuleContext<T,P>,next:RowLayoutState)=>{
        if(options.state===undefined){
            ctx.updateState(fallback,()=>next);
            if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(e){options.onStorageError?.(e);}
        }
        options.onChange?.(next);
    };
    const pin=(ctx:ModuleContext<T,P>,id:RowId,side?:RowPinSide)=>{
        const s=read(ctx);change(ctx,{...s,pins:[...s.pins.filter(p=>p.id!==id),...(side?[{id,side}]:[])]});
    };
    const height=(ctx:ModuleContext<T,P>,id:RowId,n?:number)=>{
        const s=read(ctx);change(ctx,{...s,heights:[...s.heights.filter(h=>h.id!==id),...(n===undefined?[]:[{id,height:clampRowHeight(n)}])]});
    };
    const expandAll=(ctx:ModuleContext<T,P>,expanded:boolean)=>change(ctx,{...read(ctx),expanded:expanded&&options.getChildren?expandableIds(ctx.rows,ctx.getRowId,options.getChildren):[]});
    const auto=(ctx:InteractionContext<T,P>,id:RowId)=>{
        const row=ctx.presentation?.rowLayout?.positions.find(p=>!('kind' in p)&&p.id===id);
        if(!row||'kind' in row)return;
        const cols=ctx.getTable()?.getColumnLayout?.().model.positions.map(p=>({id:p.column.id,width:p.width}))??ctx.columns.filter(c=>!c.hidden);
        if(options.getAutoRowHeight){height(ctx,id,options.getAutoRowHeight(row.row,cols));return;}
        // Measure the currently rendered row, including custom content. Do not mount offscreen rows.
        const element=Array.from(ctx.getTable()?.getElement()?.querySelectorAll<HTMLElement>('.vt__row')??[]).find(el=>el.dataset.pgLayoutId===JSON.stringify(id));
        if(!element)return;
        const contents=Array.from(element.querySelectorAll<HTMLElement>('.vt__value')).filter(el=>el.clientWidth>0);
        let needed=MIN_ROW_HEIGHT;
        for(const content of contents){
            const copy=content.cloneNode(true) as HTMLElement;
            Object.assign(copy.style,{position:'fixed',visibility:'hidden',pointerEvents:'none',width:content.clientWidth+'px',height:'auto',maxHeight:'none',whiteSpace:'normal',overflow:'visible',overflowWrap:'anywhere'});
            content.parentElement!.append(copy);
            try{needed=Math.max(needed,copy.scrollHeight+10);}finally{copy.remove();}
        }
        height(ctx,id,needed);
    };
    function Panel({ctx}:{ctx:InteractionContext<T,P>}){
        const s=read(ctx);
        const [selected,setSelected]=useState<RowId|null>(null);
        const visible=ctx.presentation?.rowLayout?.positions.filter(p=>!('kind' in p))??[];
        const ids=[...new Set([...s.pins.map(p=>p.id),...s.heights.map(h=>h.id),...visible.slice(0,100).map(p=>p.id)])];
        const id=selected??ids[0];
        const current=visible.find(p=>p.id===id);
        return <div className="pg__row-layout-panel pg__settings-fields"><h3>Макет строк</h3>
            <div className="pg__row-layout-actions">
                {options.getChildren&&<><button type="button" onClick={()=>expandAll(ctx,true)}>Раскрыть все строки</button><button type="button" onClick={()=>expandAll(ctx,false)}>Свернуть все строки</button></>}
                <button type="button" disabled={!s.pins.length} onClick={()=>change(ctx,{...s,pins:[]})}>Открепить все строки</button>
                <button type="button" disabled={!s.heights.length} onClick={()=>change(ctx,{...s,heights:[]})}>Сбросить высоты строк</button>
            </div>
            <label>Строка (ID)<select aria-label="Строка для настройки" value={ids.findIndex(x=>x===id)} onChange={e=>setSelected(ids[Number(e.target.value)]??null)}>
                {ids.map((x,i)=><option key={JSON.stringify(x)} value={i}>{String(x)} ({typeof x==='number'?'число':'текст'})</option>)}
            </select></label>
            {id!==undefined&&<><label>Закрепление<select aria-label="Закрепление строки" value={s.pins.find(p=>p.id===id)?.side??''} onChange={e=>pin(ctx,id,e.target.value as RowPinSide||undefined)}><option value="">Не закреплена</option><option value="top">Сверху</option><option value="bottom">Снизу</option></select></label>
                <HeightField key={JSON.stringify([id,s.heights.find(h=>h.id===id)?.height])} value={s.heights.find(h=>h.id===id)?.height??current?.height??32} change={n=>height(ctx,id,n)}/>
                <button type="button" onClick={()=>height(ctx,id)}>Высота по умолчанию</button></>}
            <small>Первые 100 видимых строк и сохранённые настройки. Любую строку можно настроить через ПКМ.</small>
        </div>;
    }
    return {
        id:'row-layout',requiresUI:['settings','context-menu'],headless:options.headless===true,
        optional:['tree-data','analytics','range-selection','row-selection','keyboard','clipboard','presets'],
        preset:ctx=>versionedPreset(read(ctx),readRowLayoutState,next=>change(ctx,next),options.state!==undefined&&!options.onChange),
        enhanceRowPresentation(ctx,table,previous){
            const s=read(ctx),heights=new Map(s.heights.map(h=>[h.id,h.height])),base=table.rowHeight??32;
            if(ctx.hasModule('tree-data')){
                if(options.getChildren)throw new Error('PainlessGrid: tree-data owns children; omit RowLayout getChildren');
                if(!previous?.rowLayout)throw new Error('PainlessGrid: tree presentation missing');
                let totalHeight=0;
                const positions=previous.rowLayout.positions.map(p=>{
                    const height='kind' in p?p.height:heights.get(p.id)??p.height,start=totalHeight;
                    totalHeight+=height;
                    return {...p,height,start,end:totalHeight};
                });
                const rowLayout={positions,totalHeight},pins=rowPins(s),{top,body,bottom}=partitionPinnedRows(rowLayout,pins);
                return {...previous,rowLayout,rowPins:pins,selectionPositions:[...top,...body.positions,...bottom]};
            }
            const expandedIds=new Set(s.expanded);
            const layout=composeRowLayout({rows:ctx.rows,getRowId:ctx.getRowId,getChildren:options.getChildren,expandedIds,
                rowHeight:(row,depth)=>heights.get(ctx.getRowId(row))??(typeof base==='function'?base(row,depth):base)},previous?.rowLayout);
            const pins=rowPins(s),{top,body,bottom}=partitionPinnedRows(layout,pins);
            return {...previous,values:previous?.values??new Map(),rowLayout:layout,rowPins:pins,selectionPositions:[...top,...body.positions,...bottom],expandedIds,
                onExpandedChange:next=>change(ctx,{...read(ctx),expanded:[...next]}),
                ...(options.getChildren?{expanderColumnId:EXPANDER,indentSize:8}:{})};
        },
        decorateInteractionColumns(columns){
            if(!options.getChildren)return columns;
            if(columns.some(c=>c.id===EXPANDER))throw new Error('PainlessGrid: reserved column ID '+EXPANDER);
            return [{id:EXPANDER,width:62,pin:'left',header:null,align:'left',renderCell:()=>null},...columns];
        },
        rowProps(row){return {'data-pg-layout-id':JSON.stringify(row.id),className:'pg__layout-row'} as import('react').HTMLAttributes<HTMLTableRowElement>;},
        contextMenuItems(ctx,target){
            const s=read(ctx),id=target.kind==='cell'?target.rowId:undefined;
            const side=id===undefined?undefined:s.pins.find(p=>p.id===id)?.side;
            return [
                ...(id===undefined?[]:[
                    {id:'top',group:'Строка',label:'Закрепить сверху',checked:side==='top',run:()=>pin(ctx,id,side==='top'?undefined:'top')},
                    {id:'bottom',group:'Строка',label:'Закрепить снизу',checked:side==='bottom',run:()=>pin(ctx,id,side==='bottom'?undefined:'bottom')},
                    {id:'unpin',group:'Строка',label:'Открепить строку',disabled:!side,run:()=>pin(ctx,id)},
                    {id:'auto',group:'Строка',label:'Подобрать высоту строки',run:()=>auto(ctx,id)},
                    {id:'increase',group:'Строка',label:'Увеличить высоту строки',run:()=>{const p=ctx.presentation?.rowLayout?.positions.find(p=>!('kind' in p)&&p.id===id);height(ctx,id,(p?.height??32)+8);}},
                    {id:'decrease',group:'Строка',label:'Уменьшить высоту строки',run:()=>{const p=ctx.presentation?.rowLayout?.positions.find(p=>!('kind' in p)&&p.id===id);height(ctx,id,(p?.height??32)-8);}},
                    {id:'reset-height',group:'Строка',label:'Высота по умолчанию',disabled:!s.heights.some(h=>h.id===id),run:()=>height(ctx,id)},
                ]),
                {id:'unpin-all',group:'Строка',label:'Открепить все строки',disabled:!s.pins.length,run:()=>change(ctx,{...s,pins:[]})},
                {id:'reset-heights',group:'Строка',label:'Сбросить высоты строк',disabled:!s.heights.length,run:()=>change(ctx,{...s,heights:[]})},
                ...(options.getChildren?[{id:'expand-all',group:'Строка',label:'Раскрыть все строки',run:()=>expandAll(ctx,true)},{id:'collapse-all',group:'Строка',label:'Свернуть все строки',run:()=>expandAll(ctx,false)}]:[]),
            ];
        },
        settingsTabs(ctx){return [{id:'row-layout',label:'Строки',render:()=> <Panel ctx={ctx}/>}];},
    };
}
// Untyped singleton carries no row-specific callbacks; factory remains strongly typed.
export const RowLayoutModule=createRowLayoutModule<any,any>();
