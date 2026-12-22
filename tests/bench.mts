import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { buildGridView, buildRowModel, getWindow, readGridState, columnTotals } from '../src/core.ts';

const sizes = [10_000,100_000,1_000_000];
function bench(size:number) {
    global.gc?.();
    const rows = Array.from({length:size},(_,id)=>({id,brand:'B'+id%100,price:(id*37)%9511}));
    const columns = ['id','brand','price'].map(id=>({id,width:100,getValue:row=>row[id]}));
    const state=readGridState({filters:{brand:{selectedKeys:['string:B0','string:B5','string:B10','string:B20','string:B30',
        'string:B40','string:B50','string:B60','string:B70','string:B80']}},sort:[{columnId:'price',direction:'desc'}]});
    const t0 = performance.now();
    const full=buildRowModel({rows,getRowId:r=>r.id,expandedIds:new Set(),rowHeight:40});
    const t1 = performance.now();
    let max=0;
    for(let i=0;i<10000;i++){
        const w=getWindow(full.positions,i*full.totalHeight/10000,720,5);
        max=Math.max(max,w.end-w.start);
    }
    const t2=performance.now();
    const filtered=buildGridView(rows,columns,state,undefined);
    const t3=performance.now();
    const totals=columnTotals(filtered.rows,[columns[2]]);
    const t4=performance.now();
    assert.equal(filtered.rows.length,size/10);
    assert.ok(totals.get('price')>0);assert.ok(max<=29);
    return {size,layoutMs:+(t1-t0).toFixed(2),windowsMs:+(t2-t1).toFixed(2),filterSortMs:+(t3-t2).toFixed(2),sumMs:+(t4-t3).toFixed(2),maxRows:max};
}
bench(1000);
console.table(sizes.map(bench));
