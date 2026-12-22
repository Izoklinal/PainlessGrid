import type { RowId } from '../model.js';
import { bounds, valueKey, valueText } from '../gridModel.js';
import type { GridValue, DataColumn, Selection } from '../gridModel.js';

export type EditReason = 'edit' | 'paste' | 'fill' | 'undo' | 'redo';
export interface GridEdit {
    rowId: RowId;
    columnId: string;
    previous: GridValue;
    value: GridValue;
}
export interface EditOptions<T> {
    editable?: boolean | ((row: T) => boolean);
    editor?: 'text' | 'number' | 'date' | 'boolean' | readonly string[];
    parseEdit?: (text:string,row:T) => GridValue;
    validateEdit?: (value:GridValue,row:T) => string | undefined | null;
}
type EditableColumn<T> = DataColumn<T> & EditOptions<T>;
export function canEdit<T>(column:EditableColumn<T>,row:T) {
    return !!column.getValue && (typeof column.editable === 'function' ? column.editable(row) : column.editable === true);
}

/** TSV from spreadsheet clipboards can contain quoted tabs, newlines and escaped quotes. */
export function parseTsv(text:string) {
    const rows:string[][] = [];
    let line:string[]=[], value='', quoted=false, ended=false;
    for(let i=0;i<text.length;i++) {
        const c = text[i]; ended=false;
        if(quoted) {
            if(c==='"' && text[i+1]==='"') { value+='"'; i++; }
            else if(c==='"') quoted=false;
            else value+=c;
        } else if(c==='"' && !value) quoted=true;
        else if(c==='\t') {line.push(value);value='';}
        else if(c==='\n' || c==='\r') {
            if(c==='\r' && text[i+1]==='\n') i++;
            line.push(value); rows.push(line); line=[]; value=''; ended=true;
        } else value+=c;
    }
    if(quoted) throw new Error('В буфере обмена есть незакрытая кавычка.');
    if(!ended) rows.push([...line,value]);
    return rows;
}

export function parseEditValue<T>(column:EditableColumn<T>,row:T,raw:string) {
    if(column.parseEdit) return column.parseEdit(raw,row);
    const kind = column.editor ?? (typeof column.getValue?.(row)==='number' ? 'number' : 'text');
    if(kind==='number') {
        if(!raw.trim()) return null;
        const text=raw.trim().replace(/[ \u00a0\u202f]/g,'').replace(',','.');
        if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text) || !Number.isFinite(Number(text)))
            throw new Error('Введите число.');
        return Number(text);
    }
    if(kind==='boolean') {
        const text=raw.trim().toLowerCase();
        if(['true','да','1'].includes(text)) return true;
        if(['false','нет','0'].includes(text)) return false;
        throw new Error('Допустимые значения — Да или Нет.');
    }
    if(kind==='date') {
        if(!raw) return null;
        const d=new Date(raw);
        if(!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==raw) throw new Error('Ожидается дата ГГГГ-ММ-ДД.');
        return column.getValue?.(row) instanceof Date ? d : raw;
    }
    if(Array.isArray(kind) && !kind.includes(raw)) throw new Error('Значение отсутствует в списке.');
    return raw;
}
export function editText<T>(column:EditableColumn<T>,row:T) {
    const value=valueText(column.getValue?.(row));
    return column.editor==='date' ? value.slice(0,10) : value;
}

/** Validate the whole block before notifying the owner. Never mutate the caller's rows. */
export function prepareEdits<T>(rows:readonly T[], columns:readonly EditableColumn<T>[], getId:(row:T)=>RowId,
    selection:Selection, input:string[][]):GridEdit[] {
    const { r0,r1,c0,c1 }=bounds(selection);
    if(!input.length || !input[0].length || input.some(line=>line.length!==input[0].length))
        throw new Error('Для вставки нужен прямоугольный диапазон.');
    const fill=input.length===1 && input[0].length===1;
    const h=fill?r1-r0+1:input.length, w=fill?c1-c0+1:input[0].length;
    if(r0<0 || c0<0 || r0+h>rows.length || c0+w>columns.length)
        throw new Error('Диапазон выходит за пределы таблицы.');
    const edits:GridEdit[]=[];
    for(let i=0;i<h;i++) for(let j=0;j<w;j++) {
        const row=rows[r0+i], column=columns[c0+j];
        try {
            if(!canEdit(column,row)) throw new Error('Ячейка доступна только для чтения.');
            const previous=column.getValue!(row);
            const value=parseEditValue(column,row,fill?input[0][0]:input[i][j]);
            const error=column.validateEdit?.(value,row);
            if(error) throw new Error(error);
            if(!Object.is(previous,value)) edits.push({rowId:getId(row),columnId:column.id,value,previous});
        } catch(e) { throw new Error('Строка '+(r0+i+1)+', '+column.id+'. '+(e as Error).message); }
    }
    return edits;
}
export function reverseEdits(edits:readonly GridEdit[]):GridEdit[] {
    return edits.map(e=>({...e,previous:e.value,value:e.previous}));
}
export function checkHistory<T>(rows:Iterable<T>, columns:readonly EditableColumn<T>[], getId:(row:T)=>RowId, edits:readonly GridEdit[]) {
    const targets = new Set(edits.map(e=>e.rowId)), byId = new Map<RowId,T>();
    const byColumn = new Map(columns.map(c=>[c.id,c]));
    for(const row of rows) {
        const id=getId(row);
        if(targets.has(id)) byId.set(id,row);
        if(targets.size===byId.size) break;
    }
    for(const edit of edits) {
        const row=byId.get(edit.rowId), c=byColumn.get(edit.columnId);
        if(row===undefined || !c || !canEdit(c,row) || valueKey(c.getValue!(row))!==valueKey(edit.previous))
            throw new Error('Данные изменились. Повторите операцию с текущими значениями.');
        const error=c.validateEdit?.(edit.value,row);
        if(error) throw new Error(error);
    }
}
