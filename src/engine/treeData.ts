import { positiveSize } from '../model.js';
import type { RowId, RowPosition, RowLayout } from '../model.js';

export type TreeParentId<T> = (row:T)=>RowId|null|undefined;
export interface TreeNode<T>{
    id:RowId; row:T; parentId:RowId|null; depth:number; rootId:RowId;
    children:RowId[];
}
export interface TreeIndex<T>{
    nodes:ReadonlyMap<RowId,TreeNode<T>>;
    roots:readonly RowId[];
    rows:readonly T[];
}
const isId=(value:unknown):value is RowId=>typeof value==='string'||typeof value==='number'&&Number.isFinite(value);

/** Build once per immutable input snapshot. Iterative even for deep trees. */
export function buildTreeIndex<T>(rows:readonly T[],getId:(row:T)=>RowId,getParentId:TreeParentId<T>,orphans:'root'|'error'='root'):TreeIndex<T>{
    const nodes=new Map<RowId,TreeNode<T>>(),roots:RowId[]=[];
    for(const row of rows){
        const id=getId(row),parentId=getParentId(row)??null;
        if(!isId(id)||parentId!==null&&!isId(parentId))throw new Error('PainlessGrid: invalid tree ID');
        if(nodes.has(id))throw new Error('PainlessGrid: duplicate tree ID '+String(id));
        nodes.set(id,{id,row,parentId,depth:0,rootId:id,children:[]});
    }
    for(const node of nodes.values()){
        const parent=node.parentId===null?undefined:nodes.get(node.parentId);
        if(parent)parent.children.push(node.id);
        else{
            if(node.parentId!==null&&orphans==='error')throw new Error('PainlessGrid: missing tree parent '+String(node.parentId));
            node.parentId=null;roots.push(node.id);
        }
    }
    const stack=[...roots];let visited=0;
    while(stack.length){
        const node=nodes.get(stack.pop()!)!;visited++;
        for(const id of node.children){
            const child=nodes.get(id)!;
            child.depth=node.depth+1;child.rootId=node.rootId;stack.push(id);
        }
    }
    if(visited!==nodes.size)throw new Error('PainlessGrid: cycle in tree data');
    return {nodes,roots,rows};
}

/** Matches plus their ancestors, not unrelated descendants. Preserve input order for stable sort. */
export function includeTreeAncestors<T>(tree:TreeIndex<T>,matches:readonly T[],getId:(row:T)=>RowId):readonly T[]{
    if(matches===tree.rows)return matches;
    const included=new Set<RowId>();
    for(const row of matches){
        let node=tree.nodes.get(getId(row));
        while(node&&!included.has(node.id)){
            included.add(node.id);
            node=node.parentId===null?undefined:tree.nodes.get(node.parentId);
        }
    }
    return tree.rows.filter(row=>included.has(getId(row)));
}

/** Apply a global sort's order to sibling lists, then emit depth-first query rows. */
export function orderTreeRows<T>(tree:TreeIndex<T>,sorted:readonly T[],getId:(row:T)=>RowId):T[]{
    const children=new Map<RowId|null,RowId[]>();
    for(const row of sorted){
        const id=getId(row),node=tree.nodes.get(id);
        if(!node)throw new Error('PainlessGrid: unknown tree row '+String(id));
        const siblings=children.get(node.parentId);
        if(siblings)siblings.push(id);else children.set(node.parentId,[id]);
    }
    const roots=children.get(null)??[],stack=[...roots].reverse(),result:T[]=[];
    while(stack.length){
        const id=stack.pop()!;result.push(tree.nodes.get(id)!.row);
        const nested=children.get(id);
        if(nested)for(let i=nested.length-1;i>=0;i--)stack.push(nested[i]);
    }
    if(result.length!==sorted.length)throw new Error('PainlessGrid: tree query must include ancestors');
    return result;
}
export function treeBranchIds<T>(tree:TreeIndex<T>,rows:readonly T[],getId:(row:T)=>RowId):Set<RowId>{
    const ids=new Set<RowId>();
    for(const row of rows){
        const parent=tree.nodes.get(getId(row))!.parentId;
        if(parent!==null)ids.add(parent);
    }
    return ids;
}

/** Query order is independent of expansion. Geometry uses only visible nodes. */
export function layoutTree<T>(tree:TreeIndex<T>,ordered:readonly T[],getId:(row:T)=>RowId,expanded:ReadonlySet<RowId>,rowHeight:number|((row:T,depth:number)=>number)):RowLayout<T>{
    const branches=treeBranchIds(tree,ordered,getId),positions:RowPosition<T>[]=[];
    let totalHeight=0,hiddenBelowDepth=Infinity;
    for(const row of ordered){
        const id=getId(row),node=tree.nodes.get(id)!;
        if(node.depth>hiddenBelowDepth)continue;
        hiddenBelowDepth=Infinity;
        const expandable=branches.has(id),isExpanded=expandable&&expanded.has(id);
        if(!isExpanded)hiddenBelowDepth=node.depth;
        const height=positiveSize(typeof rowHeight==='function'?rowHeight(row,node.depth):rowHeight,32),start=totalHeight;
        totalHeight+=height;
        if(node.depth===0&&positions.length)positions[positions.length-1].isLastInGroup=true;
        positions.push({row,id,depth:node.depth,rootId:node.rootId,index:positions.length,expandable,expanded:isExpanded,height,start,end:totalHeight,isLastInGroup:false});
    }
    if(positions.length)positions[positions.length-1].isLastInGroup=true;
    return {positions,totalHeight};
}

export interface TreeDataState{
    version:1;
    mode:'default'|'all'|'none';
    expanded:RowId[];
    collapsed:RowId[];
}
export const emptyTreeState:TreeDataState={version:1,mode:'default',expanded:[],collapsed:[]};
export function readTreeState(raw:unknown):TreeDataState{
    if(!raw||typeof raw!=='object'||(raw as Partial<TreeDataState>).version!==1)return emptyTreeState;
    const s=raw as Partial<TreeDataState>,ids=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter(isId))]:[];
    const collapsed=ids(s.collapsed),closed=new Set(collapsed);
    return {version:1,mode:s.mode==='all'||s.mode==='none'?s.mode:'default',expanded:ids(s.expanded).filter(id=>!closed.has(id)),collapsed};
}
export function treeExpandedIds<T>(tree:TreeIndex<T>,branches:ReadonlySet<RowId>,state:TreeDataState,defaultDepth:number,revealMatches:boolean):Set<RowId>{
    const expanded=new Set(state.expanded),collapsed=new Set(state.collapsed),result=new Set<RowId>();
    for(const id of branches){
        const auto=state.mode==='all'||state.mode==='default'&&(revealMatches||tree.nodes.get(id)!.depth<defaultDepth);
        if(!collapsed.has(id)&&(auto||expanded.has(id)))result.add(id);
    }
    return result;
}
export function changeTreeExpansion(state:TreeDataState,previous:ReadonlySet<RowId>,next:ReadonlySet<RowId>):TreeDataState{
    const open=new Set(state.expanded),closed=new Set(state.collapsed);
    for(const id of previous)if(!next.has(id)){open.delete(id);closed.add(id);}
    for(const id of next)if(!previous.has(id)){closed.delete(id);open.add(id);}
    return {...state,expanded:[...open],collapsed:[...closed]};
}
