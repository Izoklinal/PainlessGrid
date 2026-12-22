import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { GridIcon } from './GridIcon.js';
import type { GridMenuItem } from './gridTypes.js';

export function GridContextMenu({ x, y, groups, close, onError }: {
    x: number; y: number; groups: readonly (readonly [string, readonly GridMenuItem[]])[];
    close: () => void; onError: (error: unknown) => void;
}) {
    const root = useRef<HTMLDivElement>(null), sub = useRef<HTMLDivElement>(null);
    const parents = useRef(new Map<string, HTMLButtonElement>());
    const [active, setActive] = useState<string | null>(null);
    const [rootPosition, setRootPosition] = useState({left:x,top:y});
    const [subPosition, setSubPosition] = useState({left:0,top:0});
    const focusSub = useRef(false);
    const items = groups.find(([id])=>id===active)?.[1];
    useLayoutEffect(()=>{
        const el = root.current;
        if (!el) return;
        const place = () => setRootPosition({
            left:Math.max(4,Math.min(x,window.innerWidth-el.offsetWidth-4)),
            top:Math.max(4,Math.min(y,window.innerHeight-el.offsetHeight-4)),
        });
        place(); el.querySelector('button')?.focus({preventScroll:true});
        window.addEventListener('resize',place);
        return ()=>window.removeEventListener('resize',place);
    },[x,y]);
    useLayoutEffect(()=>{
        const parent = active && parents.current.get(active), el = sub.current, main = root.current;
        if (!parent || !el || !main) return;
        const rect=main.getBoundingClientRect(), anchor=parent.getBoundingClientRect();
        const width=el.offsetWidth, height=el.offsetHeight;
        let left = rect.right - 1;
        if (left + width > window.innerWidth-4) left = rect.left-width+1;
        let top = anchor.top;
        if (left < 4) {
            left = Math.max(4, Math.min(rect.left,window.innerWidth-width-4));
            top = rect.bottom + height <= window.innerHeight-4 ? rect.bottom-1 : rect.top-height+1;
        }
        setSubPosition({left,top:Math.max(4,Math.min(top,window.innerHeight-height-4))});
        if (focusSub.current) {
            el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
            focusSub.current=false;
        }
    },[active,rootPosition,items?.length]);
    function navigate(event: KeyboardEvent<HTMLDivElement>) {
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        if (!buttons.length) return;
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key==='Home'?0:event.key==='End'?buttons.length-1:
            event.key==='ArrowDown'?(index+1)%buttons.length:
            event.key==='ArrowUp'?(index<0?buttons.length-1:(index+buttons.length-1)%buttons.length):-1;
        if (next>=0) { event.preventDefault(); buttons[next].focus(); }
    }
    function open(id:string, keyboard=false) {
        if (keyboard && id===active) sub.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
        else { focusSub.current=keyboard; setActive(id); }
    }
    return createPortal(<>
        <div ref={root} className="dg__context-menu dg__context-root" role="menu" aria-label="Действия таблицы"
            style={rootPosition} onKeyDown={event=>{
                if (event.key==='ArrowRight') {
                    const id = (document.activeElement as HTMLElement)?.dataset.menuGroup;
                    if(id) {event.preventDefault();open(id,true);}
                } else navigate(event);
            }}>
            {groups.map(([id])=><button type="button" key={id} role="menuitem" aria-haspopup="menu" aria-expanded={active===id}
                data-menu-group={id} className={active===id?'is-active':''}
                ref={el=>{if(el)parents.current.set(id,el);else parents.current.delete(id);}}
                onPointerEnter={()=>open(id)} onClick={()=>open(id,true)}>
                <span>{id}</span><span className="dg__menu-arrow" aria-hidden="true">›</span>
            </button>)}
        </div>
        {active && items && <div ref={sub} className="dg__context-menu dg__context-submenu" role="menu" aria-label={active}
            style={subPosition} onKeyDown={event=>{
                if(event.key==='ArrowLeft') {
                    event.preventDefault(); parents.current.get(active)?.focus(); setActive(null);
                } else navigate(event);
            }}>
            {items.map(item=><button key={item.id} type="button" role={item.checked===undefined?'menuitem':'menuitemcheckbox'}
                aria-checked={item.checked} disabled={item.disabled} onClick={()=>{
                    if(!item.keepOpen) close();
                    Promise.resolve().then(item.onSelect).catch(onError);
                }}>
                {item.checked!==undefined && <span className={'dg__menu-check'+(item.checked?' is-checked':'')} aria-hidden="true">{item.checked&&<GridIcon name="check"/>}</span>}
                <span>{item.label}</span>
            </button>)}
        </div>}
    </>, document.body);
}
