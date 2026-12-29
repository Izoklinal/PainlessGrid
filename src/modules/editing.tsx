import { useEffect, useRef, useState } from 'react';
import type { GridModule, InteractionContext, ModuleContext, ResolvedGridColumn } from '../modular/types.js';
import type { RowId } from '../types.js';
import type { Selection } from '../engine/selection.js';
import { bounds } from '../engine/selection.js';
import { canEdit, editText, parseTsv, prepareEdits, reverseEdits } from '../engine/edit.js';
import type { EditReason, GridEdit } from '../engine/edit.js';
import { cellView, decorateCells, decorateSummaryCell, focusViewport, interactiveTarget, ownsCells, presentedIndex, setCellRange } from '../modular/cells.js';
import { applyGridEdits } from '../engine/modularEdit.js';
import './editing.css';

export type { EditReason, GridEdit } from '../engine/edit.js';

export interface EditingOptions<T> {
    /** Observer of an accepted transaction. Return the same array to Grid to acknowledge it. */
    onRowsChange?: (rows: readonly T[], edits: readonly GridEdit[], reason: EditReason) => void;
    historyLimit?: number;
}
interface History<T> {
    source: readonly T[];
    rows: readonly T[];
    undo: readonly GridEdit[][];
    redo: readonly GridEdit[][];
}
interface Session<T> { rowId: RowId; columnId: string; source: readonly T[]; original: string }
const SESSION='pg.editing.session', NOTICE='pg.editing.notice';

function history<T,P>(ctx:ModuleContext<T,P>):History<T> {
    const initial:History<T>={source:ctx.inputRows,rows:ctx.inputRows,undo:[],redo:[]};
    const old=ctx.getState(initial);
    return old.source===ctx.inputRows || old.rows===ctx.inputRows ? old : initial;
}
function writable<T,P>(c:ResolvedGridColumn<T,P>,row:T) { return !!c.setValue && canEdit(c,row); }
function session<T,P>(ctx:InteractionContext<T,P>) {
    const s=ctx.getInteractionState<Session<T>|null>(SESSION,null);
    return s?.source===ctx.inputRows ? s : null;
}
function close<T,P>(ctx:InteractionContext<T,P>,focus=true) {
    ctx.updateInteractionState<Session<T>|null>(SESSION,null,()=>null);
    if(focus)focusViewport(ctx);
}
function notice<T,P>(ctx:InteractionContext<T,P>,message:string) {
    ctx.updateInteractionState(NOTICE,'',()=>message);
}
function start<T,P>(ctx:InteractionContext<T,P>,rowId:RowId,columnId:string) {
    const i=ctx.rowIndex.get(rowId), row=i===undefined?undefined:ctx.rows[i], c=ctx.columns.find(c=>c.id===columnId&&!c.hidden);
    const r=presentedIndex(ctx,'data',rowId), col=cellView(ctx).columnIndex.get(columnId);
    if(row===undefined||!c||!writable(c,row)||r===undefined||col===undefined)return false;
    const point={row:r,column:col};
    setCellRange(ctx,{anchor:point,focus:point});
    ctx.updateInteractionState<Session<T>|null>(SESSION,null,()=>({rowId,columnId,source:ctx.inputRows,original:editText(c,row)}));
    notice(ctx,'');
    return true;
}
function Editor<T,P>({column,original,commit,cancel,viewport}:{column:ResolvedGridColumn<T,P>;original:string;commit:(s:string)=>void;cancel:(focus?:boolean)=>void;viewport:HTMLElement|null|undefined}) {
    const [draft,setDraft]=useState(original);
    const latest=useRef(cancel);latest.current=cancel;
    useEffect(()=>{
        const scroll=()=>latest.current(false);
        viewport?.addEventListener('scroll',scroll);
        return ()=>viewport?.removeEventListener('scroll',scroll);
    },[viewport]);
    const choices=column.editor==='boolean'?['true','false']:Array.isArray(column.editor)?column.editor:null;
    const props={autoFocus:true,className:'pg__edit-input','aria-label':'Редактировать значение',value:draft,
        onBlur:()=>cancel(false),onKeyDown:(e:import('react').KeyboardEvent)=>{
            e.stopPropagation();
            if(e.nativeEvent.isComposing)return;
            if(e.key==='Escape'){e.preventDefault();cancel();}
            if(e.key==='Enter'){e.preventDefault();commit(draft);}
        }};
    return choices?<select {...props} onChange={e=>setDraft(e.target.value)}>{choices.map(v=><option key={v} value={v}>{column.editor==='boolean'?v==='true'?'Да':'Нет':v}</option>)}</select>:
        <input {...props} type={column.editor==='date'?'date':'text'} onFocus={e=>e.target.select()} onChange={e=>setDraft(e.target.value)}/>;
}

function prepare<T,P>(ctx:InteractionContext<T,P>,range:Selection,input:string[][]) {
    const {columns}=cellView(ctx), rect=bounds(range);
    const fill=input.length===1&&input[0].length===1;
    const height=fill?rect.r1-rect.r0+1:input.length;
    const presented=ctx.presentedCells?.rows;
    const rows:T[]=[];
    for(let i=rect.r0;i<rect.r0+height;i++){
        const point=presented?.[i];
        if(presented && point?.kind!=='data')throw new Error('Итоги и строки вне таблицы нельзя редактировать.');
        const row=point?.kind==='data'?point.row:ctx.rows[i];
        if(row===undefined)throw new Error('Диапазон выходит за пределы таблицы.');
        if(!ctx.rowIndex.has(ctx.getRowId(row)))throw new Error('Вложенные строки доступны только для чтения.');
        rows.push(row);
    }
    const adjusted={anchor:{row:0,column:rect.c0},focus:{row:height-1,column:rect.c1}};
    return prepareEdits(rows,columns.map(c=>c.setValue?c:{...c,editable:false}),ctx.getRowId,adjusted,input);
}

export function createEditingModule<T=unknown,P=undefined>(options:EditingOptions<T>={}):GridModule<T,P> {
    function submit(ctx:InteractionContext<T,P>,reason:EditReason,input?:string[][],range?:Selection|null) {
        try {
            const h=history(ctx), latest=(reason==='undo'?h.undo:reason==='redo'?h.redo:[]).at(-1);
            const edits=latest?(reason==='undo'?reverseEdits(latest):latest):input&&range?prepare(ctx,range,input):[];
            if(!edits.length){close(ctx);return;}
            const rows=applyGridEdits(h.rows,ctx.sourceColumns,ctx.getRowId,edits);
            const limit=Math.max(0,Math.floor(options.historyLimit??50));
            const undo=reason==='undo'?h.undo.slice(0,-1):limit?[...h.undo,latest??edits].slice(-limit):[];
            const redo=reason==='undo'?[...h.redo,latest!]:reason==='redo'?h.redo.slice(0,-1):[];
            const next:History<T>={source:ctx.inputRows,rows,undo:limit?undo:[],redo};
            options.onRowsChange?.(rows,edits,reason);
            ctx.updateState(h,()=>next);close(ctx);notice(ctx,'Изменено ячеек: '+edits.length);
        }catch(e){notice(ctx,e instanceof Error?e.message:'Не удалось изменить данные.');}
    }
    return {
        id:'editing', focusable:true, optional:['range-selection','keyboard','clipboard','analytics','context-menu'],
        transformRows:ctx=>history(ctx).rows,
        summaryCellProps:(id,c,ctx)=>ownsCells(ctx,'editing')?decorateSummaryCell(id,c,ctx):undefined,
        decorateInteractionColumns(columns,ctx){
            const active=session(ctx);
            return decorateCells(columns,ctx,'editing').map(c=>!c.setValue?c:{
                ...c,cellProps:cell=>{
                    const props=c.cellProps?.(cell)??{};
                    return {...props,onDoubleClick:e=>{
                        props.onDoubleClick?.(e);
                        if(!e.defaultPrevented&&!interactiveTarget(e.target)&&start(ctx,cell.id,c.id))e.preventDefault();
                    }};
                },
                renderCell:cell=>{
                    if(active?.rowId!==cell.id||active.columnId!==c.id||!writable(c,cell.row))return c.renderCell(cell);
                    return <Editor key={JSON.stringify([cell.id,c.id,active.original])} column={c} original={active.original} viewport={ctx.getTable()?.getElement()} cancel={focus=>close(ctx,focus)}
                        commit={raw=>{
                            const row=presentedIndex(ctx,'data',cell.id),col=cellView(ctx).columnIndex.get(c.id);
                            if(row===undefined||col===undefined)return;
                            const point={row,column:col};submit(ctx,'edit',[[raw]],{anchor:point,focus:point});
                        }}/>;
                }
            });
        },
        onKeyDown(e,ctx){
            if(interactiveTarget(e.target)||e.nativeEvent.isComposing||e.altKey)return;
            const key=e.key.toLowerCase(),control=e.ctrlKey||e.metaKey,{range,columns}=cellView(ctx);
            if(control && ['z','y'].includes(key)){
                e.preventDefault();submit(ctx,key==='y'||e.shiftKey?'redo':'undo');return;
            }
            if(!range)return;
            if(control&&key==='d'){
                const {r0,r1,c0,c1}=bounds(range);
                if(r0===r1)return;
                e.preventDefault();
                const point=ctx.presentedCells?.rows[r0];
                if(point?.kind==='summary'){notice(ctx,'Итоги нельзя редактировать.');return;}
                const row=point?.kind==='data'?point.row:ctx.rows[r0];
                const values=columns.slice(c0,c1+1).map(c=>editText(c,row));
                submit(ctx,'fill',Array.from({length:r1-r0},()=>values),{anchor:{row:r0+1,column:c0},focus:{row:r1,column:c1}});return;
            }
            if(!control&&['F2','Enter'].includes(e.key)){
                const p=ctx.presentedCells?.rows[range.focus.row];
                if(p?.kind==='summary')return;
                const id=p?.kind==='data'?p.id:ctx.getRowId(ctx.rows[range.focus.row]);
                if(start(ctx,id,columns[range.focus.column].id))e.preventDefault();
            }
        },
        onPaste(e,ctx){
            const {range}=cellView(ctx);
            if(interactiveTarget(e.target)||!range)return;
            e.preventDefault();
            try{submit(ctx,'paste',parseTsv(e.clipboardData.getData('text/plain')),range);}
            catch(error){notice(ctx,(error as Error).message);}
        },
        contextMenuItems(ctx,target){
            const h=history(ctx);
            const rowIndex=target.kind==='cell'?ctx.rowIndex.get(target.rowId):undefined;
            const column=target.kind==='cell'?ctx.columns.find(c=>c.id===target.columnId):undefined;
            const canStart=rowIndex!==undefined&&column!==undefined&&writable(column,ctx.rows[rowIndex]);
            return [
                ...(target.kind==='cell'&&target.columnId?[{id:'edit',group:'Редактирование',label:'Редактировать ячейку',disabled:!canStart,run:()=>{start(ctx,target.rowId,target.columnId!);}}]:[]),
                {id:'undo',group:'Редактирование',label:'Отменить изменение',disabled:!h.undo.length,run:()=>submit(ctx,'undo')},
                {id:'redo',group:'Редактирование',label:'Повторить изменение',disabled:!h.redo.length,run:()=>submit(ctx,'redo')},
            ];
        },
        renderInteractionStatus(ctx){
            const h=history(ctx),message=ctx.getInteractionState(NOTICE,'');
            return <>{(h.undo.length>0||h.redo.length>0)&&<><button type="button" className="pg__edit-action" disabled={!h.undo.length} onClick={()=>submit(ctx,'undo')}>Отменить</button>
                <button type="button" className="pg__edit-action" disabled={!h.redo.length} onClick={()=>submit(ctx,'redo')}>Повторить</button></>}{message&&<span className="pg__edit-notice" aria-live="polite">{message}</span>}</>;
        },
    };
}
// Generic singleton can be installed on any row type, without host-specific callbacks.
export const EditingModule=createEditingModule<any,any>();
