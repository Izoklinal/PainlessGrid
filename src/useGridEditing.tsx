import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import type { KeyboardEvent, ClipboardEvent, RefObject } from 'react';
import { allFilteredRows, bounds } from './gridModel.js';
import type { Selection } from './gridModel.js';
import type { RowId } from './model.js';
import type { VirtualTableHandle, CellContext } from './types.js';
import type { DataGridProps, GridColumn } from './gridTypes.js';
import { canEdit, editText, parseTsv, prepareEdits, reverseEdits, checkHistory } from './engine/edit.js';
import type { EditReason, GridEdit } from './engine/edit.js';

interface Editor { row:number; column:number; original:string }
interface Options<T,P> {
    data: readonly T[]; rows:readonly T[]; columns:readonly GridColumn<T,P>[];
    getRowId:(row:T)=>RowId; sourceChildren:(row:T)=>readonly T[]|undefined;
    grid:RefObject<VirtualTableHandle|null>; onEdit:DataGridProps<T,P>['onEdit'];
    notice:(text:string)=>void; selection:RefObject<Selection|null>;
}
function EditorField<T,P>({ column, editor, commit, cancel }:{
    column:GridColumn<T,P>; editor:Editor; commit:(text:string)=>void; cancel:()=>void;
}) {
    const [draft,setDraft]=useState(editor.original);
    const choices=column.editor==='boolean'?['true','false']:Array.isArray(column.editor)?column.editor:null;
    const props = { autoFocus:true, className:'dg__edit', value:draft, 'aria-label':'Редактировать значение',
        onKeyDown:(event:KeyboardEvent)=>{
            event.stopPropagation();
            if(event.key==='Escape') {event.preventDefault();cancel();}
            if(event.key==='Enter') {event.preventDefault();commit(draft);}
        },
    };
    return choices ? <select {...props} onChange={e=>setDraft(e.target.value)}>
        {choices.map(v=><option key={v} value={v}>{column.editor==='boolean'?v==='true'?'Да':'Нет':v}</option>)}
    </select> : <input {...props} type={column.editor==='date'?'date':'text'}
        onFocus={e=>e.target.select()} onChange={e=>setDraft(e.target.value)}/>;
}

export function useGridEditing<T,P>({data, rows, columns, getRowId, sourceChildren, grid, onEdit, notice, selection}:Options<T,P>) {
    const [editor,setEditor]=useState<Editor|null>(null);
    const undo=useRef<GridEdit[][]>([]), redo=useRef<GridEdit[][]>([]), busy=useRef(false);
    const [saving,setSaving]=useState(false);
    const close=useCallback(()=>{
        setEditor(null); grid.current?.getElement()?.focus({preventScroll:true});
    },[grid]);
    useEffect(()=>{setEditor(null);},[rows,columns]);
    useEffect(()=>{
        if(!editor) return;
        const outside=(e:PointerEvent)=>{
            if(e.target instanceof Element && !e.target.closest('.dg__edit')) setEditor(null);
        };
        const viewport=grid.current?.getElement();
        const scroll=()=>setEditor(null);
        document.addEventListener('pointerdown',outside);
        viewport?.addEventListener('scroll',scroll);
        return ()=>{document.removeEventListener('pointerdown',outside);viewport?.removeEventListener('scroll',scroll);};
    },[editor,grid]);
    const submit=useCallback(async(reason:EditReason,input?:string[][],range?:Selection|null)=>{
        if(!onEdit || busy.current) return;
        try {
            const history=reason==='undo'?undo.current:reason==='redo'?redo.current:null;
            const latest=history?.at(-1);
            if(history && !latest) return;
            const edits=latest ? (reason==='undo'?reverseEdits(latest):latest) :
                input && range ? prepareEdits(rows,columns,getRowId,range,input) : [];
            if(!edits.length) {close();return;}
            if(history) checkHistory(allFilteredRows(data,sourceChildren),columns,getRowId,edits);
            busy.current=true; setSaving(true);
            await onEdit(edits,reason);
            if(history && latest) {
                history.pop();
                (reason==='undo'?redo:undo).current.push(latest);
            } else {
                undo.current.push(edits);
                if(undo.current.length>50) undo.current.shift();
                redo.current=[];
            }
            close();
            notice((reason==='undo'?'Отменено':reason==='redo'?'Повторено':'Изменено')+' ячеек: '+edits.length);
        } catch(e) {notice(e instanceof Error?e.message:'Не удалось сохранить изменения.');}
        finally {busy.current=false;setSaving(false);}
    },[onEdit,rows,columns,getRowId,data,sourceChildren,notice,close]);
    const start=useCallback((row:number,column:number)=>{
        if(!onEdit || busy.current || rows[row]===undefined || !columns[column] || !canEdit(columns[column],rows[row])) return false;
        setEditor({row,column,original:editText(columns[column],rows[row])});
        return true;
    },[onEdit,rows,columns]);
    const render=useMemo(()=>!editor ? undefined : (context:CellContext<T,P>,index:number)=>{
        if(context.index!==editor.row || index!==editor.column) return undefined;
        return <EditorField key={editor.original} editor={editor} column={columns[index]} cancel={close}
            commit={text=>void submit('edit',[[text]],{anchor:editor,focus:editor})}/>;
    },[editor,columns,close,submit]);
    function key(event:KeyboardEvent) {
        if(!onEdit || editor) return false;
        const command=event.ctrlKey||event.metaKey, code=event.key.toLowerCase();
        const range=selection.current;
        if(command && (code==='z'||code==='y')) {
            void submit(code==='y'||event.shiftKey?'redo':'undo');
        } else if(command && code==='d' && range) {
            const {r0,c0,r1,c1}=bounds(range);
            if(r0===r1) return false;
            const values=columns.slice(c0,c1+1).map(c=>editText(c,rows[r0]));
            void submit('fill',Array.from({length:r1-r0},()=>values),{anchor:{row:r0+1,column:c0},focus:{row:r1,column:c1}});
        } else if(!range || !['F2','Enter'].includes(event.key) || !start(range.focus.row,range.focus.column)) return false;
        event.preventDefault(); return true;
    }
    function paste(event:ClipboardEvent) {
        if(!onEdit || !selection.current || editor) return;
        event.preventDefault();
        try { void submit('paste',parseTsv(event.clipboardData.getData('text/plain')),selection.current); }
        catch(e) { notice((e as Error).message); }
    }
    return {start,render,key,paste,saving};
}
