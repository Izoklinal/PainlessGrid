import { buildTreeIndex, includeTreeAncestors, orderTreeRows, layoutTree, treeBranchIds, treeExpandedIds, readTreeState, changeTreeExpansion, emptyTreeState } from '../engine/treeData.js';
import type { TreeDataState, TreeIndex, TreeParentId } from '../engine/treeData.js';
import type { GridModule, ModuleContext } from '../modular/types.js';
import type { RowId } from '../types.js';
import { versionedPreset } from '../modular/presetContract.js';
import './tree-data.css';

export type { TreeDataState, TreeParentId };
export { readTreeState, emptyTreeState };

const EXPANDER='__pg_tree_expander__';
export interface TreeDataOptions<T>{
    getParentId:TreeParentId<T>;
    /** Missing parent becomes a root, or throws in strict mode. */
    orphans?:'root'|'error';
    /** Number of initially expanded levels. Default 1. */
    defaultExpandedDepth?:number;
    /** Automatically open matching paths in default mode; explicit overrides win. */
    revealMatches?:boolean;
    state?:TreeDataState;
    initialState?:Partial<TreeDataState>;
    onChange?:(state:TreeDataState)=>void;
    storageKey?:string;
    onStorageError?:(error:unknown)=>void;
}
export function createTreeDataModule<T,P=undefined>(options:TreeDataOptions<T>):GridModule<T,P>{
    let fallback=readTreeState({...emptyTreeState,...options.initialState});
    if(options.storageKey)try{
        const saved=typeof localStorage==='undefined'?null:localStorage.getItem(options.storageKey);
        if(saved)fallback=readTreeState(JSON.parse(saved));
    }catch(error){options.onStorageError?.(error);}
    let cached:TreeIndex<T>|undefined,lastGetId:((row:T)=>RowId)|undefined;
    const index=(ctx:ModuleContext<T,P>)=>{
        if(!cached||cached.rows!==ctx.sourceRows||lastGetId!==ctx.getRowId){
            cached=buildTreeIndex(ctx.sourceRows,ctx.getRowId,options.getParentId,options.orphans);
            lastGetId=ctx.getRowId;
        }
        return cached;
    };
    const read=(ctx:ModuleContext<T,P>)=>options.state??ctx.getState(fallback);
    const change=(ctx:ModuleContext<T,P>,next:TreeDataState)=>{
        if(options.state===undefined){
            ctx.updateState(fallback,()=>next);
            if(options.storageKey)try{localStorage.setItem(options.storageKey,JSON.stringify(next));fallback=next;}catch(error){options.onStorageError?.(error);}
        }
        options.onChange?.(next);
    };
    const setMode=(ctx:ModuleContext<T,P>,mode:TreeDataState['mode'])=>change(ctx,{version:1,mode,expanded:[],collapsed:[]});
    return {
        id:'tree-data',
        conflicts:['analytics','data-source'],
        optional:['sorting','filtering','advanced-filtering','settings','context-menu','presets','row-layout'],
        preset:ctx=>versionedPreset(read(ctx),readTreeState,next=>change(ctx,next),options.state!==undefined&&!options.onChange),
        completeFilteredRows:ctx=>includeTreeAncestors(index(ctx),ctx.rows,ctx.getRowId),
        orderQueriedRows:ctx=>orderTreeRows(index(ctx),ctx.rows,ctx.getRowId),
        buildRowPresentation(ctx,table){
            const tree=index(ctx),branches=treeBranchIds(tree,ctx.rows,ctx.getRowId);
            const expanded=treeExpandedIds(tree,branches,read(ctx),Math.max(0,options.defaultExpandedDepth??1),
                options.revealMatches!==false&&ctx.filtered===true);
            const layout=layoutTree(tree,ctx.rows,ctx.getRowId,expanded,table.rowHeight??32);
            return {values:new Map(),rowLayout:layout,selectionPositions:layout.positions,expandedIds:expanded,
                onExpandedChange:next=>change(ctx,changeTreeExpansion(read(ctx),expanded,next)),
                expanderColumnId:EXPANDER,indentSize:0};
        },
        decorateInteractionColumns(columns){
            if(columns.some(c=>c.id===EXPANDER))throw new Error('PainlessGrid: reserved column ID '+EXPANDER);
            return [{id:EXPANDER,width:112,pin:'left',header:<span title="Уровень иерархии">Ветвь</span>,align:'left',
                renderCell:({depth})=><span className="pg__tree-depth" title={'Уровень '+(depth+1)}>{depth+1}</span>,
                cellProps:({depth})=>({className:'pg__tree-cell',style:{'--pg-tree-indent':Math.min(depth,7)*10+'px'} as import('react').CSSProperties})},...columns];
        },
        rowProps(row){return {'aria-level':row.depth+1,'data-pg-tree-depth':row.depth,'data-pg-tree-id':JSON.stringify(row.id)} as import('react').HTMLAttributes<HTMLTableRowElement>;},
        contextMenuItems(ctx){
            return [
                {id:'expand',group:'Дерево',label:'Раскрыть всё дерево',run:()=>setMode(ctx,'all')},
                {id:'collapse',group:'Дерево',label:'Свернуть всё дерево',run:()=>setMode(ctx,'none')},
                {id:'reset',group:'Дерево',label:'Сбросить раскрытие дерева',run:()=>setMode(ctx,'default')},
            ];
        },
        settingsTabs(ctx){return [{id:'tree-data',label:'Дерево',render:()=> <div className="pg__settings-fields"><h3>Дерево</h3>
            <button type="button" onClick={()=>setMode(ctx,'all')}>Раскрыть всё дерево</button>
            <button type="button" onClick={()=>setMode(ctx,'none')}>Свернуть всё дерево</button>
            <button type="button" onClick={()=>setMode(ctx,'default')}>Сбросить раскрытие дерева</button>
        </div>}];},
        // Expansion is usable without settings or context-menu.
        renderInteractionStatus(ctx){return <div className="pg__tree-status">
            <span>Видимых узлов: {ctx.presentation?.rowLayout?.positions.length??0} / {ctx.rows.length}</span>
            <button type="button" onClick={()=>setMode(ctx,'all')}>Раскрыть всё</button>
            <button type="button" onClick={()=>setMode(ctx,'none')}>Свернуть всё</button>
            <button type="button" onClick={()=>setMode(ctx,'default')}>Сбросить</button>
        </div>;},
    };
}
