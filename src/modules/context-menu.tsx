import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, HTMLAttributes, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { GridMenuTarget, InteractionContext, ModularMenuItem } from '../modular/types.js';
import './context-menu.css';

export interface ContextMenuOptions {
    onError?: (error: unknown) => void;
}
interface OpenMenu { x: number; y: number; target: GridMenuTarget; token: number }
const groupsOf = (items: readonly ModularMenuItem[]) => {
    const groups = new Map<string, ModularMenuItem[]>();
    for (const item of items) {
        const key = item.group || 'Действия';
        const list = groups.get(key);
        if (list) list.push(item); else groups.set(key, [item]);
    }
    return [...groups];
};
function targetAt<T,P>(ctx: InteractionContext<T,P>, viewport: HTMLElement, element: Element): GridMenuTarget {
    const cell = element.closest<HTMLElement>('td.vt__cell,th.vt__header,th.vt__filter,[data-pg-summary-id]');
    if (!cell || !viewport.contains(cell)) return {kind:'table'};
    const position = ctx.getTable()?.getColumnLayout?.().model.positions[Number(cell.getAttribute('aria-colindex'))-1];
    const columnId = position && ctx.columns.some(c => c.id === position.column.id && !c.hidden) ? position.column.id : undefined;
    if(cell.dataset.pgSummaryId)return {kind:'summary',summaryId:cell.dataset.pgSummaryId,...(columnId===undefined?{}:{columnId})};
    if (cell.tagName === 'TH') return columnId === undefined ? {kind:'table'} : {kind:'header',columnId};
    const index = Number(cell.closest('tr')?.getAttribute('data-pg-menu-row') ?? NaN);
    if (!Number.isInteger(index) || index < 0 || index >= ctx.rows.length) return {kind:'table'};
    return {kind:'cell',rowId:ctx.getRowId(ctx.rows[index]), ...(columnId === undefined ? {} : {columnId})};
}
function nativeTarget(element: Element) {
    const interactive = element.closest('input,textarea,select,a,button,[role="button"],[contenteditable="true"],[data-pg-interactive]');
    return Boolean(interactive && !interactive.classList.contains('pg__sort') && !interactive.classList.contains('pg__row-checkbox'));
}
function theme(viewport: HTMLElement): CSSProperties {
    const s = getComputedStyle(viewport);
    return {font:s.font, color:s.color, colorScheme:s.colorScheme,
        '--pg-menu-surface': s.getPropertyValue('--vt-resolved-surface') || s.backgroundColor,
        '--pg-menu-border': s.getPropertyValue('--vt-resolved-border'),
        '--pg-menu-accent': s.getPropertyValue('--vt-resolved-accent'),
    } as CSSProperties;
}
function Menu({ menu, items, viewport, close, execute }: {
    menu: OpenMenu; items: readonly ModularMenuItem[]; viewport: HTMLElement;
    close: (restore?:boolean) => void; execute: (item:ModularMenuItem)=>void;
}) {
    const groups = groupsOf(items);
    const [active,setActive] = useState<string|null>(null);
    const narrow = window.innerWidth < 510;
    const root = useRef<HTMLDivElement>(null), sub = useRef<HTMLDivElement>(null);
    const parents = useRef(new Map<string, HTMLButtonElement>());
    const focusChild = useRef(false);
    const [rootPosition,setRootPosition] = useState({left:menu.x,top:menu.y});
    const [subPosition,setSubPosition] = useState({left:menu.x,top:menu.y});
    const children = groups.find(([g])=>g===active)?.[1];
    useLayoutEffect(()=>{
        const el=root.current;
        if(!el)return;
        setRootPosition({left:Math.max(4,Math.min(menu.x,innerWidth-el.offsetWidth-4)),
            top:Math.max(4,Math.min(menu.y,innerHeight-el.offsetHeight-4))});
        el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
    },[menu]);
    useLayoutEffect(()=>{
        const el=sub.current, main=root.current;
        const parent=active ? parents.current.get(active) : undefined;
        if(!active || !el || !main || !parent)return;
        const rect=main.getBoundingClientRect();
        let left=narrow?rect.left:rect.right-1;
        if(!narrow && left+el.offsetWidth>innerWidth-4)left=rect.left-el.offsetWidth+1;
        let top=narrow?rect.top:parent.getBoundingClientRect().top;
        left=Math.max(4,Math.min(left,innerWidth-el.offsetWidth-4));
        top=Math.max(4,Math.min(top,innerHeight-el.offsetHeight-4));
        setSubPosition({left,top});
        if(focusChild.current){el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});focusChild.current=false;}
    },[active,rootPosition,narrow,children?.length]);
    useEffect(()=>{
        const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node)&&!sub.current?.contains(e.target as Node))close(false);};
        const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}};
        const scroll=(e:Event)=>{if(!(e.target instanceof Node)||(!root.current?.contains(e.target)&&!sub.current?.contains(e.target)))close(false);};
        const resized=()=>close(false);
        document.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',key,true);
        window.addEventListener('scroll',scroll,true);window.addEventListener('resize',resized);window.addEventListener('blur',resized);
        return ()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',key,true);
            window.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',resized);window.removeEventListener('blur',resized);};
    },[close]);
    function navigate(event:ReactKeyboardEvent<HTMLDivElement>) {
        const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        if(!buttons.length)return;
        const i=buttons.indexOf(document.activeElement as HTMLButtonElement);
        const n=event.key==='Home'?0:event.key==='End'?buttons.length-1:event.key==='ArrowDown'?(i+1)%buttons.length:
            event.key==='ArrowUp'?(i<0?buttons.length-1:(i+buttons.length-1)%buttons.length):-1;
        if(n>=0){event.preventDefault();buttons[n].focus();}
        else if(event.key==='Tab'){close(false);}
    }
    const open=(id:string, keyboard=false)=>{
        if(active===id && keyboard)sub.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
        else {focusChild.current=keyboard;setActive(id);}
    };
    const back=()=>{const parent=active?parents.current.get(active):undefined;setActive(null);requestAnimationFrame(()=>parent?.focus({preventScroll:true}));};
    const style=theme(viewport);
    return createPortal(<>
        <div ref={root} role="menu" aria-label="Действия таблицы" className="pg__context-root pg__context-menu"
            style={{...style,...rootPosition,...(narrow&&active?{visibility:'hidden'}:{})}} onKeyDown={e=>{
                if(e.key==='ArrowRight'){
                    const id=(document.activeElement as HTMLElement)?.dataset.pgMenuGroup;
                    if(id){e.preventDefault();open(id,true);}
                }else navigate(e);
            }}>
            {groups.map(([group])=><button type="button" key={group} role="menuitem" aria-haspopup="menu" aria-expanded={group===active}
                ref={el=>{if(el)parents.current.set(group,el);else parents.current.delete(group);}} data-pg-menu-group={group}
                onPointerEnter={()=>{if(!narrow)open(group);}} onClick={()=>open(group,true)}><span>{group}</span><span aria-hidden="true">›</span></button>)}
        </div>
        {active&&children&&<div ref={sub} role="menu" aria-label={active} className="pg__context-sub pg__context-menu"
            style={{...style,...subPosition}} onKeyDown={e=>{if(e.key==='ArrowLeft'){e.preventDefault();back();}else navigate(e);}}>
            {narrow&&<button type="button" role="menuitem" onClick={back}>‹ Назад</button>}
            {children.map(item=><button type="button" key={item.id} role={item.checked===undefined?'menuitem':'menuitemcheckbox'}
                aria-checked={item.checked} disabled={item.disabled} onClick={()=>execute(item)}>
                {item.checked!==undefined&&<span aria-hidden="true" className="pg__context-check">{item.checked?'✓':''}</span>}<span>{item.label}</span></button>)}
        </div>}
    </>,document.body);
}
function Controller<T,P>({ctx,onError}:{ctx:InteractionContext<T,P>;onError?: ((error:unknown)=>void)|undefined}) {
    const latest=useRef(ctx); latest.current=ctx;
    const [menu,setMenu]=useState<OpenMenu|null>(null);
    const [notice,setNotice]=useState('');
    const token=useRef(0);
    const origin=useRef<HTMLElement|null>(null);
    const viewport=ctx.getTable()?.getElement();
    useEffect(()=>{
        const el=latest.current.getTable()?.getElement();if(!el)return;
        const open=(event:MouseEvent|KeyboardEvent, element:Element, x:number,y:number)=>{
            const target=targetAt(latest.current,el,element);
            if(!latest.current.getMenuItems(target).length)return;
            event.preventDefault();
            origin.current=document.activeElement instanceof HTMLElement&&el.contains(document.activeElement)?document.activeElement:el;
            setNotice('');setMenu({x,y,target,token:++token.current});
        };
        const context=(e:MouseEvent)=>{
            if(e.defaultPrevented||!(e.target instanceof Element)||nativeTarget(e.target))return;
            open(e,e.target,e.clientX,e.clientY);
        };
        const key=(e:KeyboardEvent)=>{
            if(e.defaultPrevented||!(e.target instanceof Element)||nativeTarget(e.target)||!(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')))return;
            const target=e.target===el?(el.querySelector('.pg__cell-active')??el):e.target;
            const r=target.getBoundingClientRect();open(e,target,r.left+8,r.top+8);
        };
        el.addEventListener('contextmenu',context);el.addEventListener('keydown',key);
        return ()=>{el.removeEventListener('contextmenu',context);el.removeEventListener('keydown',key);};
    },[]);
    const close=(restore=false)=>{
        setMenu(null);
        if(restore){const el=origin.current; (el?.isConnected?el:latest.current.getTable()?.getElement())?.focus({preventScroll:true});}
    };
    const execute=(item:ModularMenuItem)=>{
        close(true);
        const error=(err:unknown)=>{setNotice(err instanceof Error?err.message:'Не удалось выполнить действие');onError?.(err);};
        try { Promise.resolve(item.run()).catch(error); } catch(err){error(err);}
    };
    const items=menu?ctx.getMenuItems(menu.target):[];
    return <>{menu&&viewport&&items.length>0&&<Menu key={menu.token} menu={menu} items={items} viewport={viewport} close={close} execute={execute}/>}
        {notice&&<div className="pg__context-error" role="alert">{notice}<button type="button" onClick={()=>setNotice('')} aria-label="Закрыть сообщение">×</button></div>}</>;
}
export function createContextMenuModule(options:ContextMenuOptions={}) {
    return Object.freeze({
        id:'context-menu', focusable:true,
        rowProps<T,P>(row:import('../types.js').RowContext<T,P>,ctx:InteractionContext<T,P>) {return {'data-pg-menu-row':ctx.rowIndex.get(row.id)} as HTMLAttributes<HTMLTableRowElement>;},
        renderInteraction<T,P>(ctx:InteractionContext<T,P>) {return <Controller ctx={ctx} onError={options.onError}/>;},
    });
}
export const ContextMenuModule=createContextMenuModule();
