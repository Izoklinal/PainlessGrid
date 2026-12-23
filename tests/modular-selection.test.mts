import test from 'node:test';
import assert from 'node:assert/strict';
import { bounds, nextCell, resolveIdentitySelection, rowIdRange, rowSelection, columnSelection, toggleRowIds, selectionStats, selectionTsv, tsvValue } from '../src/engine/selection.ts';

test('identity selection survives sorting, distinguishes string IDs, and disappears when endpoint is hidden', () => {
    const range = {anchor:{rowId:1,columnId:'a'},focus:{rowId:'1',columnId:'b'}};
    const rows = new Map<number|string,number>([['1',0],[2,1],[1,2]]);
    const cols = new Map([['b',0],['a',1]]);
    assert.deepEqual(resolveIdentitySelection(range,rows,cols), {anchor:{row:2,column:1},focus:{row:0,column:0}});
    assert.deepEqual(bounds(resolveIdentitySelection(range,rows,cols)!),{r0:0,r1:2,c0:0,c1:1});
    assert.equal(resolveIdentitySelection(range,new Map([[1,0]]),cols),null);
    assert.equal(resolveIdentitySelection(range,rows,new Map([['a',0]])),null);
});
test('row IDs: large filtered select-all preserves outside IDs and never mutates prior state', () => {
    const rows=Array.from({length:100000},(_,i)=>({id:i}));
    const visible=rows.filter(r=>r.id%2===0);
    const start=new Set<number|string>([1,'1']);
    const selected=toggleRowIds(start,visible.map(r=>r.id),true);
    assert.equal(selected.size,50002);assert.equal(start.size,2);
    assert.deepEqual([...toggleRowIds(selected,visible.map(r=>r.id),false)],[1,'1']);
    assert.deepEqual(rowIdRange(visible,r=>r.id,5,2),[4,6,8,10]);
});
test('navigation clamps, jumps and uses page step across logical virtual rows', () => {
    const p={row:10,column:3};
    assert.deepEqual(nextCell(p,'End',100000,100,10,true),{row:99999,column:99});
    assert.deepEqual(nextCell(p,'PageDown',100000,100,10,false),{row:20,column:3});
    assert.deepEqual(nextCell(p,'Home',100000,100,10,false),{row:10,column:0});
    assert.deepEqual(nextCell({row:0,column:0},'ArrowUp',100000,100,10,false),{row:0,column:0});
    assert.equal(nextCell(p,'Tab',100000,100,10,false),null);
    assert.equal(nextCell(p,'End',0,100,10,true),null);
    assert.equal(rowSelection(0,0,2),null);assert.equal(columnSelection(0,2,0),null);
});
test('statistics and TSV use raw values, preserve zero, negative, null and spreadsheet text safety', () => {
    const rows=[{a:0,b:null},{a:-5,b:2},{a:3,b:'=SUM(A1)'}];
    const cols=[{id:'a',width:100,getValue:(r:typeof rows[number])=>r.a},{id:'b',width:100,getValue:(r:typeof rows[number])=>r.b}];
    const range={anchor:{row:2,column:1},focus:{row:0,column:0}};
    assert.deepEqual(selectionStats(rows,cols,range),{count:6,nonEmpty:5,numbers:4,sum:0,average:0,min:-5,max:3});
    assert.equal(selectionTsv(rows,cols,range),"0\t\r\n-5\t2\r\n3\t'=SUM(A1)");
    assert.equal(tsvValue('a\tb\n"c"'),'"a\tb\n""c"""');
});
