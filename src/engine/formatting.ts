import type { FormatRule, ValueFormat } from '../gridModel.js';

export interface ColumnFormatting {
    columnId: string;
    background?: string;
    color?: string;
    format?: ValueFormat;
    decimals?: number;
    rules?: FormatRule[];
}
export interface FormattingState { version: 1; columns: ColumnFormatting[] }
export const emptyFormatting: FormattingState = { version: 1, columns: [] };
export const formattingKinds = {condition:'Условие', scale:'От минимума к максимуму', zero:'От нуля', bar:'Полоса данных', top:'Лучшие N', bottom:'Худшие N'} as const;
export const formattingOperators = {gt:'Больше',gte:'Больше или равно',lt:'Меньше',lte:'Меньше или равно',equals:'Равно',notEquals:'Не равно',between:'Между',contains:'Содержит',empty:'Пусто',notEmpty:'Не пусто'} as const;
const hex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const object = (v:unknown): v is Record<string,unknown> => typeof v==='object' && v!==null && !Array.isArray(v);
const own = (o:object,v:unknown): v is string => typeof v==='string' && Object.hasOwn(o,v);
const formats = {number:true,rubles:true,percent:true,date:true};

export function readFormattingState(raw: unknown): FormattingState {
    const fail = (): never => {throw new Error('Некорректная конфигурация оформления');};
    if(!object(raw)||raw.version!==1||!Array.isArray(raw.columns))return fail();
    const seen=new Set<string>();
    const columns=raw.columns.map((c:unknown):ColumnFormatting=>{
        if(!object(c)||typeof c.columnId!=='string'||!c.columnId||seen.has(c.columnId))return fail();
        seen.add(c.columnId);
        const result:ColumnFormatting={columnId:c.columnId};
        for(const key of ['background','color'] as const){
            if(c[key]!==undefined){if(!hex(c[key]))return fail();result[key]=c[key];}
        }
        if(c.format!==undefined){if(!own(formats,c.format))return fail();result.format=c.format as ValueFormat;}
        if(c.decimals!==undefined){
            if(typeof c.decimals!=='number'||!Number.isInteger(c.decimals)||c.decimals<0||c.decimals>8)return fail();
            result.decimals=c.decimals;
        }
        if(c.rules!==undefined){
            if(!Array.isArray(c.rules))return fail();
            result.rules=c.rules.map((r:unknown):FormatRule=>{
                if(!object(r)||!own(formattingKinds,r.kind)||!own(formattingOperators,r.operator)||
                    (r.target!=='text'&&r.target!=='background')||!hex(r.color)||!hex(r.lowColor)||typeof r.value!=='string'||
                    (r.second!==undefined&&typeof r.second!=='string')||(r.compareTo!==undefined&&typeof r.compareTo!=='string'))return fail();
                return {kind:r.kind as FormatRule['kind'],operator:r.operator as FormatRule['operator'],target:r.target,color:r.color,lowColor:r.lowColor,value:r.value,
                    ...(typeof r.second==='string'?{second:r.second}:{}),...(typeof r.compareTo==='string'?{compareTo:r.compareTo}:{})};
            });
        }
        return result;
    });
    return {version:1,columns};
}
export function replaceFormatting(state:FormattingState,column:ColumnFormatting):FormattingState {
    const entry=readFormattingState({version:1,columns:[column]}).columns[0];
    const active=entry.background||entry.color||entry.format||entry.rules?.length;
    return {...state,columns:[...state.columns.filter(c=>c.columnId!==column.columnId),...(active?[entry]:[])]};
}
