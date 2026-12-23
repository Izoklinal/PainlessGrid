import type { RowId } from '../model.js';
import type { DataColumn, GridValue } from '../gridModel.js';
import { canEdit, checkHistory } from './edit.js';
import type { GridEdit, EditOptions } from './edit.js';

const equal=(a:GridValue,b:GridValue)=>a instanceof Date&&b instanceof Date?Object.is(a.getTime(),b.getTime()):Object.is(a,b);

type WritableColumn<T> = DataColumn<T> & EditOptions<T> & {setValue?: (row:T,value:GridValue)=>T};

/** Applies immutable setters to a fresh array only after all cells were validated. */
export function applyGridEdits<T>(rows:readonly T[],columns:readonly WritableColumn<T>[],getId:(row:T)=>RowId,edits:readonly GridEdit[]):readonly T[] {
    checkHistory(rows,columns,getId,edits);
    const byId=new Map<RowId,GridEdit[]>();
    for(const edit of edits){const list=byId.get(edit.rowId)??[];list.push(edit);byId.set(edit.rowId,list);}
    const byColumn=new Map(columns.map(c=>[c.id,c]));
    return rows.map(row=>{
        const id=getId(row),list=byId.get(id);
        if(!list)return row;
        for(const e of list)if(!equal(byColumn.get(e.columnId)!.getValue!(row),e.previous))throw new Error('Данные изменились. Повторите операцию с текущими значениями.');
        let next=row;
        for(const e of list){
            const c=byColumn.get(e.columnId);
            if(!c||!c.setValue||!canEdit(c,next))throw new Error('Ячейка доступна только для чтения.');
            next=c.setValue!(next,e.value);
            if(getId(next)!==id)throw new Error('Редактирование не может изменить ID строки.');
        }
        // A setter must actually write the raw value, including multi-cell writes.
        for(const e of list)if(!equal(byColumn.get(e.columnId)!.getValue!(next),e.value))throw new Error("Редактор не записал значение.");
        return next;
    });
}
