import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ROW_FUNCTIONS, TOTAL_FUNCTIONS } from './engine/formulas.js';

const tokenPattern=/(\[[^\]]*\]|"(?:[^"]|"")*"|'(?:[^']|'')*'|\b[A-Za-z_][A-Za-z_0-9]*(?=\s*\()|\b(?:TRUE|FALSE|NULL)\b|\d+(?:[.,]\d+)?|[+*/<>=!;-])/gi;
function highlighted(source:string){
    const parts: {value:string;kind:string}[]=[];
    let cursor=0;
    for(const m of source.matchAll(tokenPattern)){
        const index=m.index!;
        if(index>cursor)parts.push({value:source.slice(cursor,index),kind:''});
        const value=m[0], kind=value.startsWith('[')?'ref':/^["']/.test(value)?'string':/^\d/.test(value)?'number':/^[a-z]/i.test(value)?'function':'operator';
        parts.push({value,kind});cursor=index+value.length;
    }
    parts.push({value:source.slice(cursor)+'\n',kind:''});
    return parts;
}
type Props={label:string;value:string;onChange:(value:string)=>void;columns:readonly {id:string;label:string}[];total?:boolean;placeholder?:string;prefix?:'dg'|'pg'};
export function FormulaEditor({label,value,onChange,columns,total,placeholder,prefix='dg'}:Props){
    const id=useId();
    const ref=useRef<HTMLTextAreaElement>(null), pre=useRef<HTMLPreElement>(null);
    const pendingCaret=useRef<number|null>(null);
    // Restore the caret immediately after React commits the controlled value.
    // A deferred frame can steal focus from the next field or overwrite its selection.
    useLayoutEffect(()=>{
        const pos=pendingCaret.current;
        if(pos===null)return;
        pendingCaret.current=null;
        ref.current?.focus();
        ref.current?.setSelectionRange(pos,pos);
    });
    const [caret,setCaret]=useState(0),[open,setOpen]=useState(false),[selected,setSelected]=useState(0);
    const beforeCaret=value.slice(0,caret);
    const partial=/(\[[^\]]*|[A-Za-z_][A-Za-z_0-9]*)$/.exec(beforeCaret)?.[0]??'';
    const columnMode=partial.startsWith('[');
    const query=(columnMode?partial.slice(1):partial).toLowerCase();
    const functions=total?[...new Set([...TOTAL_FUNCTIONS,...ROW_FUNCTIONS])]:ROW_FUNCTIONS;
    const suggestions=[
        ...((columnMode||!partial)?columns.filter(c=>!c.id.includes(']')&&(c.id.toLowerCase().includes(query)||c.label.toLowerCase().includes(query))).map(c=>({name:c.label+' ['+c.id+']',insert:'['+c.id+']',fn:false})):[]),
        ...(!columnMode?functions.filter(f=>f.toLowerCase().startsWith(query)).map(f=>({name:f+'(…)',insert:f+'()',fn:true})):[]),
    ].slice(0,8);
    const choose=(i:number)=>{
        const item=suggestions[i];if(!item)return;
        const start=caret-partial.length;
        const tail=value.slice(caret);
        const replacement=item.insert;
        const pos=start+replacement.length-Number(item.fn);
        pendingCaret.current=pos;
        onChange(value.slice(0,start)+replacement+(columnMode&&tail.startsWith(']')?tail.slice(1):tail));
        setCaret(pos);setOpen(false);
    };
    return <div className={prefix+'__field '+prefix+'__formula-editor'}>
        <label htmlFor={id}>{label}</label>
            <div className={prefix+'__formula-code'}>
                <pre ref={pre} aria-hidden="true">{highlighted(value).map((part,i)=><span key={i} className={part.kind?prefix+'__formula-token--'+part.kind:undefined}>{part.value}</span>)}</pre>
                <textarea id={id} ref={ref} aria-label={label} rows={3} value={value} placeholder={placeholder} spellCheck={false}
                    onScroll={e=>{if(pre.current){pre.current.scrollTop=e.currentTarget.scrollTop;pre.current.scrollLeft=e.currentTarget.scrollLeft;}}}
                    onChange={e=>{onChange(e.target.value);setCaret(e.target.selectionStart);setOpen(/(\[[^\]]*|[A-Za-z_][A-Za-z_0-9]*)$/.test(e.target.value.slice(0,e.target.selectionStart)));setSelected(0);}}
                    onClick={e=>{setCaret(e.currentTarget.selectionStart);setOpen(false);}}
                    onKeyUp={e=>{if(!['ArrowDown','ArrowUp','Enter','Tab','Escape'].includes(e.key))setCaret(e.currentTarget.selectionStart);}}
                    onBlur={()=>setOpen(false)}
                    onKeyDown={e=>{
                        if(e.ctrlKey&&e.code==='Space'){e.preventDefault();setCaret(e.currentTarget.selectionStart);setOpen(true);setSelected(0);return;}
                        if(!open||!suggestions.length)return;
                        if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setSelected(i=>(i+(e.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length);}
                        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);}
                        if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();choose(Math.min(selected,suggestions.length-1));}
                    }}/>
            </div>
        {open&&suggestions.length>0&&<div className={prefix+'__formula-suggestions'} role="group" aria-label="Подсказки формулы">
            {suggestions.map((item,i)=><button type="button" key={item.insert} className={i===selected?'is-active':''} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(i)}>{item.name}</button>)}
        </div>}
    </div>;
}
