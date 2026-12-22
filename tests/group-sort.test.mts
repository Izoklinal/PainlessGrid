import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGridView, columnTotals, defaultGridState } from '../src/gridModel.ts';
import { expandedGroups, groupedLayout } from '../src/engine/groups.ts';

type Row = { id: number; subject: string; brand: string; profit: number | null; orders: number };
const rows: Row[] = [
    {id:1,subject:'A',brand:'X',profit:100,orders:1},
    {id:2,subject:'B',brand:'Y',profit:80,orders:2},
    {id:3,subject:'B',brand:'Z',profit:70,orders:3},
    {id:4,subject:'C',brand:'X',profit:-30,orders:5},
    {id:5,subject:'D',brand:'X',profit:null,orders:9},
    {id:6,subject:'B',brand:'Z',profit:20,orders:1},
];
const columns = [
    {id:'subject',width:100,getValue:(r:Row)=>r.subject,aggregate:false},
    {id:'brand',width:100,getValue:(r:Row)=>r.brand,aggregate:false},
    {id:'profit',width:100,getValue:(r:Row)=>r.profit,aggregate:'sum'},
    {id:'orders',width:100,getValue:(r:Row)=>r.orders,aggregate:'sum'},
] as const;
const state = defaultGridState();
const run = (rules: {columnId:string;direction:'asc'|'desc'}[], {nested=false,collapsed=false,overrides={},filter=state.filters} = {}) => {
    const view = buildGridView(rows,columns,{...state,sort:rules,filters:filter},undefined);
    let calls=0;
    const result = groupedLayout({rows:view.rows,getRowId:r=>r.id,expandedIds:new Set(),rowHeight:30},
        nested ? columns.slice(0,2) : columns.slice(0,1),
        {...expandedGroups(),collapsed},()=>[],undefined,{
            rules,
            getValue: (members,_group,id) => {
                calls++;
                return columnTotals(members,columns,overrides).get(id);
            },
        });
    const groups = result.layout.positions.filter(p=>'kind' in p&&p.kind==='group');
    return { result, groups, labels:groups.map(g=>g.label),calls };
};
test('group order uses aggregate, not max/min leaf, nulls last in both directions',()=>{
    const desc = run([{columnId:'profit',direction:'desc'}]);
    assert.deepEqual(desc.labels,['B','A','C','D']);
    assert.deepEqual(desc.result.data.map(p=>p.id),[2,3,6,1,4,5]);
    assert.equal(desc.calls,4);
    const asc = run([{columnId:'profit',direction:'asc'}],{collapsed:true});
    assert.deepEqual(asc.labels,['C','A','B','D']);
    assert.equal(asc.result.data.length,0);
});
test('nested siblings sort independently, and grouping keys use their actual value',()=>{
    const {groups} = run([{columnId:'profit',direction:'desc'}],{nested:true});
    assert.deepEqual(groups.map(g=>[g.depth,g.label]),[[0,'B'],[1,'Z'],[1,'Y'],[0,'A'],[1,'X'],[0,'C'],[1,'X'],[0,'D'],[1,'X']]);
    assert.deepEqual(run([{columnId:'subject',direction:'desc'}]).labels,['D','C','B','A']);
});
test('aggregation overrides, filtering and secondary sort rules affect group order',()=>{
    assert.deepEqual(run([{columnId:'profit',direction:'desc'}],{overrides:{profit:{aggregate:'max'}}}).labels,['A','B','C','D']);
    assert.deepEqual(run([{columnId:'profit',direction:'desc'}],{filter:{profit:{mode:'and',clauses:[{operator:'gte',value:'80'}]}}}).labels,['A','B']);
    assert.deepEqual(run([{columnId:'brand',direction:'asc'},{columnId:'orders',direction:'desc'}]).labels,['D','B','C','A']);
});
