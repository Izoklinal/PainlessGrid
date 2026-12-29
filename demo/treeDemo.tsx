import { useMemo, useState } from 'react';
import { Grid } from '../src/base.js';
import type { GridColumn } from '../src/base.js';
import { MiniModules } from '../src/presets/mini.js';
import { createTreeDataModule } from '../src/modules/tree-data.js';
import { SettingsHostModule } from '../src/modules/settings.js';
import { ContextMenuModule } from '../src/modules/context-menu.js';
import { RowLayoutModule } from '../src/modules/row-layout.js';
import { AdvancedFilteringModule } from '../src/modules/advanced-filtering.js';
import { RangeSelectionModule } from '../src/modules/range-selection.js';
import { ClipboardModule } from '../src/modules/clipboard.js';
import { ExcelModule } from '../src/modules/excel.js';

type Row={id:string;parent:string|null;name:string;value:number};
const rows:Row[]=[
    {id:'a',parent:null,name:'A root',value:10},
    {id:'b',parent:null,name:'B root',value:90},
    {id:'a1',parent:'a',name:'A child',value:15},
    {id:'a2',parent:'a',name:'A second',value:30},
    {id:'a11',parent:'a1',name:'Needle',value:20},
    {id:'b1',parent:'b',name:'B child',value:5},
    {id:'b2',parent:'b',name:'B second',value:50},
];
const columns:GridColumn<Row>[]=[
    {id:'name',header:'Название',width:260,getValue:r=>r.name},
    {id:'value',header:'Значение',width:150,getValue:r=>r.value},
    {id:'id',header:'ID',width:130,getValue:r=>r.id},
];
const getId=(r:Row)=>r.id;
const tree=createTreeDataModule<Row>({getParentId:r=>r.parent,storageKey:'painlessgrid.demo.tree.v1'});
const modules=[...MiniModules,tree,SettingsHostModule,ContextMenuModule,RowLayoutModule,AdvancedFilteringModule,RangeSelectionModule,ClipboardModule,ExcelModule];
export function TreeDemo(){
    const [large,setLarge]=useState(false);
    const data=useMemo(()=>large?Array.from({length:100000},(_,i):Row=>({id:String(i),parent:i===0?null:String(Math.floor((i-1)/5)),name:'Узел '+i,value:i})):rows,[large]);
    return <section><div className="demo-head"><div><h1>Иерархические данные</h1><a href="?mini">← Модули</a></div>
        <label><input type="checkbox" checked={large} onChange={e=>setLarge(e.target.checked)}/>100 000 узлов</label></div>
        <Grid rows={data} columns={columns} modules={modules} getRowId={getId} ariaLabel="Tree grid"/>
    </section>;
}
