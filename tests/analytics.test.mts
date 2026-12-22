import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildGridView, readGridState, defaultGridState, columnTotals, matchClause, compileFilter, getFacets, valueKey,
    measureColumns, foldColumns, parsePreset, presetFile, createFormatter, compilePaint, defaultRule, compileFormulas,
    parseFormula, groupedLayout, expandedGroups, toggleRowGroup, getWindow, scopedRows,
} from '../src/core.ts';
const rows = [
    {id:1, brand:'A', type:'C', value:10, n:1, kids:[{id:11,brand:'B',type:'D',value:90,n:1}]},
    {id:2, brand:'B', type:'C',value:0,n:2},
    {id:3, brand:'A',type:'D',value:-5,n:2},
    {id:4, brand:'B',type:'D',value:25,n:0},
];
const columns = ['id','brand','type','value','n'].map(id=>({id,width:110,getValue:r=>r[id]}));
const children = r=>r.kids;
test('aggregates, missing values, integer and fractional weights, explicit opt out',()=>{
    for (const [mode,expected] of Object.entries({sum:30,avg:7.5,min:-5,max:25,count:4,distinct:4,median:5,weightedAvg:0})) {
        assert.equal(columnTotals([...rows,{value:null},{value:NaN}],columns,{value:{aggregate:mode,weightColumnId:'n'}}).get('value'),expected);
    }
    assert.equal(columnTotals(rows,columns,{brand:{aggregate:'distinct'}}).get('brand'),2);
    assert.equal(columnTotals(rows,columns,{value:{aggregate:false}}).has('value'),false);
    assert.equal(columnTotals([rows[3]],columns,{value:{aggregate:'weightedAvg',weightColumnId:'n'}}).has('value'),false);
    assert.equal(columnTotals(rows,columns,{value:{aggregate:'weightedAvg',weightColumnId:'n'}}).get('value'),0);
});
test('facets count across children and ignore only the current column',()=>{
    const state=readGridState({filters:{brand:{selectedKeys:[valueKey('A')]},value:{clauses:[{operator:'gt',value:'0'}]}}});
    const facets=getFacets('brand',rows,columns,state,children);
    assert.deepEqual(facets.map(x=>[x.label,x.count]),[['A',1],['B',2]]);
    assert.deepEqual(buildGridView(rows,columns,state,children).rows.map(r=>r.id),[1]);
    const values=[false,'false',0,'0','a;b','a\nb',null,' ',new Date('2025-01-02')];
    assert.equal(new Set(values.map(valueKey)).size,values.length);
    for(const v of values) {
        const match=compileFilter({mode:'and',selectedKeys:[valueKey(v)],clauses:[]});
        assert.deepEqual(values.filter(match),[v]);
    }
    assert.equal(compileFilter({mode:'or',clauses:[],selectedKeys:[]})(1),false);
    assert.ok(matchClause('1,5',{operator:'gt',value:'1'}));
    const search=buildGridView(rows,columns,readGridState({search:'b'}),children);
    assert.deepEqual(scopedRows(search.rows,search,children,'roots').map(r=>r.id),[2,4]);
    assert.deepEqual(scopedRows(search.rows,search,children,'leaves').map(r=>r.id),[11,2,4]);
});
test('nested grouping preserves selection indexes, physical height, user depth and collapsible ancestors',()=>{
    const layout = e=>groupedLayout({rows,getRowId:r=>r.id,getChildren:children,rowHeight:40,expandedIds:new Set([1])},columns.slice(1,3),e,r=>[String(r.length)]);
    const initial=layout(expandedGroups());
    assert.equal(initial.layout.positions.length,11);
    assert.equal(initial.layout.totalHeight,6*36+5*40);
    assert.deepEqual(initial.data.map(r=>[r.id,r.index,r.depth]),[[1,0,0],[11,1,1],[3,2,0],[2,3,0],[4,4,0]]);
    const group=initial.layout.positions[0];
    const after=layout(toggleRowGroup(expandedGroups(),group.id));
    assert.deepEqual(after.data.map(r=>r.id),[2,4]);
    assert.equal(after.layout.positions[1].start,36);
    assert.deepEqual(getWindow(after.layout.positions,36,36,0),{start:1,end:2});
    const closed=layout({collapsed:true,exceptions:new Set()});
    assert.equal(closed.data.length,0);
    assert.equal(closed.layout.positions.length,2);
});
test('width samples include endpoints, locked columns stay unchanged, folds restore manual visibility',()=>{
    const cols=columns.map((c,i)=>({...c,group:'X',hidden:i===0,hideable:i!==2,resizable:i!==3}));
    const folded=foldColumns(cols,['X']);
    assert.deepEqual(folded.items.filter(c=>!c.hidden).map(c=>c.id),['brand','type']);
    assert.equal(foldColumns(cols,[]).items.filter(c=>!c.hidden).length,4);
    const sizes=measureColumns([{brand:'abc'},{brand:'def'},{brand:'W'.repeat(60)}],cols,()=>'',s=>s.length*10,{},2);
    assert.equal(sizes.get('brand'),626);assert.equal(sizes.has('value'),false);
});
test('rules compare columns, preserve signed colors, ties and data bars',()=>{
    const paint = rules=>compilePaint(columns[3],rules,columns,()=>rows);
    const base={...defaultRule(),target:'text'};
    const sign=paint([{...base,kind:'zero'}]);
    assert.equal(sign(rows[0]).color,base.color);assert.equal(sign(rows[2]).color,base.lowColor);assert.equal(sign(rows[1]).color,undefined);
    assert.equal(paint([{...base,kind:'scale'}])(rows[2]).color,base.lowColor);
    assert.equal(paint([{...base,kind:'top',value:'1'}])(rows[3]).color,base.color);
    assert.equal(paint([{...base,compareTo:'n'}])(rows[1]).color,undefined);
    assert.match(paint([{...base,kind:'bar'}])(rows[2]).bar,/#dc2626/);
    assert.match(createFormatter({format:'percent',decimals:1})(2.25),/^2,3 %$/);
});
test('formulas with dependencies reject cycles and executable strings',()=>{
    assert.equal(parseFormula('-(2,5 + 2) * [n] / 2').evaluate(()=>4),-9);
    assert.throws(()=>parseFormula('globalThis.alert(1)'));
    assert.equal(parseFormula('1 / 0').evaluate(()=>2),null);
    const fs = compileFormulas(columns,[
        {id:'calc:1',label:'ratio',expression:'[value]/[n]'},
        {id:'calc:2',label:'percent',expression:'[calc:1]*100'},
        {id:'calc:3',label:'cycle',expression:'[calc:4]'},
        {id:'calc:4',label:'cycle',expression:'[calc:3]'},
        {id:'calc:5',label:'missing',expression:'[missing]'},
    ]);
    assert.equal(fs.errors.size,3); assert.equal(fs.computed[1].getValue(rows[0]),1000);
    assert.equal(fs.computed[1].getValue(rows[3]),null);
});
test('v1 preset validation, new fields, hostile color input',()=>{
    const state=readGridState({...defaultGridState(),groupBy:['brand','type','type'],groupSummaries:['n'],collapsedGroups:['X'],search:'item',
        formulas:[{id:'calc:1',label:'label',expression:'[n]*2'}],
        columns:{n:{format:'rubles',decimals:10,aggregate:'avg',rules:[defaultRule(),{...defaultRule(),color:'url(a)'}]}},
        filters:{brand:{selectedKeys:['string:A']}}});
    assert.equal(state.columns.n.rules.length,1);assert.equal(state.columns.n.decimals,8);
    assert.deepEqual(state.groupBy,['brand','type']);
    assert.deepEqual(parsePreset(JSON.parse(JSON.stringify(presetFile({name:'example',state})))).state,state);
});

test('persisted formula chains have the same maximum depth in either order', () => {
    const formulas = Array.from({length: 65}, (_, index) => ({
        id: 'calc:' + index, label: String(index),
        expression: index ? '[calc:' + (index - 1) + '] + 1' : '[value]',
    }));
    for (const list of [formulas, [...formulas].reverse()]) {
        const { computed, errors } = compileFormulas(columns, readGridState({formulas: list}).formulas);
        assert.deepEqual([...errors.keys()], ['calc:64']);
        assert.equal(computed.find(c => c.id === 'calc:63')?.getValue(rows[0]), 73);
    }
});

test('zero-based paint only reads the painted value', () => {
    const rule = { ...defaultRule(), kind:'zero', target:'text' };
    const paint = compilePaint(columns[3], [rule], columns, () => {
        throw new Error('Unnecessary full scan');
    });
    assert.equal(paint(rows[0]).color, rule.color);
    assert.deepEqual(paint(rows[1]), {});
    assert.equal(paint(rows[2]).color, rule.lowColor);
});
