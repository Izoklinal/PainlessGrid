import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTreeIndex, includeTreeAncestors, orderTreeRows, layoutTree, treeBranchIds, treeExpandedIds, readTreeState, changeTreeExpansion, emptyTreeState } from '../src/engine/treeData.js';
import { resolveModules } from '../src/modular/registry.js';
type R={id:string|number;parent:string|number|null;value:number};
const id=(r:R)=>r.id,parent=(r:R)=>r.parent;
const data:R[]=[
    {id:'leaf',parent:'child',value:-1},{id:'a',parent:null,value:12},
    {id:'b',parent:null,value:3},{id:'child',parent:'a',value:8},
    {id:'sibling',parent:'a',value:0},{id:'other',parent:'b',value:2},
];
test('tree: arbitrary input order, sibling sorting, ancestral filtering and independent visibility',()=>{
    const tree=buildTreeIndex(data,id,parent);
    assert.equal(tree.nodes.get('leaf')?.depth,2);
    assert.deepEqual(orderTreeRows(tree,[...data].sort((a,b)=>a.value-b.value),id).map(id),['b','other','a','sibling','child','leaf']);
    const matches=includeTreeAncestors(tree,[data[0]],id);
    assert.deepEqual(orderTreeRows(tree,matches,id).map(id),['a','child','leaf']);
    const ordered=orderTreeRows(tree,data,id);
    assert.deepEqual(layoutTree(tree,ordered,id,new Set(),32).positions.map(p=>p.id),['a','b']);
    const expanded=new Set(['a','child','b']);
    const layout=layoutTree(tree,ordered,id,expanded,(_,d)=>32+d*4);
    assert.deepEqual(layout.positions.map(p=>p.id),['a','child','leaf','sibling','b','other']);
    assert.equal(layout.totalHeight,32+36+40+36+32+36);
    assert.equal(ordered.length,6);
    assert.deepEqual(orderTreeRows(tree,includeTreeAncestors(tree,[data[1]],id),id).map(id),['a']);
    assert.equal(layoutTree(tree,[],id,expanded,32).totalHeight,0);
});
test('tree: invalid IDs, cycles, duplicate IDs and orphan policy',()=>{
    assert.throws(()=>buildTreeIndex([{id:1,parent:1,value:0}],id,parent),/cycle/);
    assert.throws(()=>buildTreeIndex([{id:1,parent:2,value:0},{id:2,parent:1,value:0}],id,parent),/cycle/);
    assert.throws(()=>buildTreeIndex([data[0],data[0]],id,parent),/duplicate/);
    assert.throws(()=>buildTreeIndex([{id:NaN,parent:null,value:0}],id,parent),/invalid/);
    const orphan={id:1,parent:'missing',value:0};
    assert.deepEqual(buildTreeIndex([orphan],id,parent).roots,[1]);
    assert.throws(()=>buildTreeIndex([orphan],id,parent,'error'),/missing/);
    assert.deepEqual(buildTreeIndex([{id:1,parent:null,value:0},{id:'1',parent:1,value:0}],id,parent).roots,[1]);
});
test('tree: expansion policy, filter reveal and explicit overrides round trip',()=>{
    const tree=buildTreeIndex(data,id,parent),branches=treeBranchIds(tree,data,id);
    const initial=treeExpandedIds(tree,branches,emptyTreeState,1,false);
    assert.deepEqual([...initial].sort(),['a','b']);
    const revealed=treeExpandedIds(tree,branches,emptyTreeState,1,true);
    assert.ok(revealed.has('child'));
    const next=new Set(revealed);next.delete('child');
    const changed=changeTreeExpansion(emptyTreeState,revealed,next);
    assert.deepEqual(readTreeState(JSON.parse(JSON.stringify(changed))),changed);
    assert.deepEqual([...treeExpandedIds(tree,branches,changed,1,true)].sort(),['a','b']);
    assert.deepEqual(readTreeState({version:1,mode:'all',expanded:[1,1,'1',null],collapsed:[1]}),{version:1,mode:'all',expanded:['1'],collapsed:[1]});
});
test('tree: 100k-deep chain remains iterative; ancestor closure and layout linear',()=>{
    const rows:R[]=Array.from({length:100000},(_,i)=>({id:i,parent:i===0?null:i-1,value:i}));
    const tree=buildTreeIndex(rows,id,parent);
    assert.equal(tree.nodes.get(99999)?.depth,99999);
    const completed=includeTreeAncestors(tree,[rows[99999]],id);
    assert.equal(completed.length,100000);
    const ordered=orderTreeRows(tree,[...completed].reverse(),id);
    assert.equal(ordered[0].id,0);
    const branches=treeBranchIds(tree,ordered,id);
    const expanded=treeExpandedIds(tree,branches,{...emptyTreeState,mode:'all'},1,false);
    const layout=layoutTree(tree,ordered,id,expanded,32);
    assert.equal(layout.positions.length,100000);
    assert.equal(layout.totalHeight,3200000);
    assert.equal(layout.positions.at(-1)?.id,99999);
});
test('tree: conflicting ownership rejected',()=>{
    assert.throws(()=>resolveModules([{id:'tree-data',conflicts:['analytics','data-source']},{id:'analytics'}]),/conflicts/);
});
