import { TreeDemo } from './treeDemo.js';
import { WorkerDemo } from './workerDemo.js';
import { DataSourceDemo } from "./dataSource.js";
import { createRowLayoutModule } from '../src/modules/row-layout.js';
import { useMemo, useRef, useState } from 'react';
import { Grid } from '../src/base.js';
import type { GridColumn, GridModule } from '../src/base.js';
import { MiniModules } from '../src/presets/mini.js';
import { ExcelModule } from '../src/modules/excel.js';
import { RowSelectionModule, createRowSelectionModule } from '../src/modules/row-selection.js';
import { RangeSelectionModule } from '../src/modules/range-selection.js';
import { KeyboardModule } from '../src/modules/keyboard.js';
import { ColumnLayoutModule, createColumnLayoutModule } from '../src/modules/column-layout.js';
import { ContextMenuModule } from '../src/modules/context-menu.js';
import { SettingsModule, SettingsHostModule, createSettingsModule } from '../src/modules/settings.js';
import { AdvancedFilteringModule, createAdvancedFilteringModule, type AdvancedFilterState } from '../src/modules/advanced-filtering.js';
import { FormattingModule, createFormattingModule } from '../src/modules/formatting.js';
import { AnalyticsModule, createAnalyticsModule } from '../src/modules/analytics.js';
import { FormulaModule, useFormulaModule } from '../src/modules/formulas.js';
import { ChartModule, createChartModule } from '../src/modules/charts.js';
import { PresetModule, createPresetModule, type PresetApi, type PresetCatalog, type GridPreset } from '../src/modules/presets.js';
import { PivotModule, createPivotModule } from '../src/modules/pivot.js';
import { EditingModule } from '../src/modules/editing.js';
import { ClipboardModule } from '../src/modules/clipboard.js';
import type { RowId } from '../src/base.js';

type Row = { id: number; brand: string; price: number; date: Date };
const columns: GridColumn<Row>[] = [
    { id: 'id', header: 'ID', aggregate:false, category: 'Карточка', width: 100, getValue: row => row.id },
    { id: 'brand', header: 'Бренд', category: 'Карточка', width: 150, getValue: row => row.brand, editable:true, setValue:(row,value)=>({...row,brand:String(value)}) },
    { id: 'price', header: 'Цена', category: 'Метрики', width: 140, getValue: row => row.price, align: 'right', editable:true, editor:'number', validateEdit:value=>typeof value==='number'&&value>=0?null:'Цена должна быть неотрицательной.', setValue:(row,value)=>({...row,price:Number(value)}) },
];
const dateColumn: GridColumn<Row> = {id:"date",header:"Дата",width:160,getValue:row=>row.date,renderCell:({row})=>row.date.toISOString().slice(0,10)};
const persistedFilters = createAdvancedFilteringModule({storageKey:"painlessgrid.demo.filters.v1"});
const getId = (row: Row) => row.id;
const CustomModule: GridModule<Row> = {
    id: 'custom',
    preset:ctx=>({version:1,label:'Пример расширения',snapshot:ctx.getInteractionState('demo.count',false),prepare:raw=>{if(typeof raw!=='boolean')throw new Error('Ожидалось логическое значение');return ()=>ctx.updateInteractionState('demo.count',false,()=>raw);}}),
    requires: ['status'],
    contextMenuItems: ctx => [{id:'toggle',group:'Действия',label:'Показать число строк',checked:ctx.getInteractionState('demo.count',false),
        run:()=>ctx.updateInteractionState('demo.count',false,old=>!old)}],
    settingsTabs: ctx => [{id:'custom',label:'Пример расширения',render:()=> <label>Показывать число строк <input type="checkbox" checked={ctx.getInteractionState('demo.count',false)} onChange={e=>ctx.updateInteractionState('demo.count',false,()=>e.target.checked)}/></label>}],
    renderInteractionStatus: ctx=>ctx.getInteractionState('demo.count',false)?<span>Строк в примере: {ctx.rows.length}</span>:null,
    renderStatus: ({ rows }) => <span>Сумма: {rows.reduce((sum, row) => sum + row.price, 0)}</span>,
};
const persistedLayout = createColumnLayoutModule({ storageKey: 'painlessgrid.demo.layout.v1' });
const persistedSettings = createSettingsModule({storageKey:"painlessgrid.demo.settings.v1"});
const persistedFormatting=createFormattingModule({storageKey:'painlessgrid.demo.formatting.v1'});
const persistedAnalytics=createAnalyticsModule({storageKey:"painlessgrid.demo.analytics.v1"});
const persistedPresets=createPresetModule({storageKey:"painlessgrid.demo.presets.v1"});
const persistedChart=createChartModule({storageKey:"painlessgrid.demo.charts.v1"});
const persistedPivot=createPivotModule({storageKey:"painlessgrid.demo.pivot.v1"});
const headlessAnalytics=createAnalyticsModule({headless:true,initialState:{showTotals:true}});
const headlessFormatting=createFormattingModule({headless:true,initialState:{version:1,columns:[{columnId:'price',format:'rubles',decimals:0}]}});
const headlessModules=[headlessAnalytics,headlessFormatting];
const modularSchemaSource=async(signal:AbortSignal)=>{const response=await fetch('/modular-schema.json',{signal});if(!response.ok)throw new Error('Схема недоступна');return response.json();};
const standard = [...MiniModules, CustomModule];
const withExcel = [...standard, ExcelModule];

const apiInitial:GridPreset={version:1,id:'server-default',name:'Серверный вид',sections:[
    {moduleId:'advanced-filtering',version:1,data:{version:1,search:'',filters:[{columnId:'brand',mode:'and',clauses:[],quick:'Beta'}]}},
    {moduleId:'formatting',version:1,data:{version:1,columns:[]}},
]};
function PresetApiDemo({rows}:{rows:readonly Row[]}){
    const api=useRef<PresetApi|null>(null);
    const [catalog,setCatalog]=useState<PresetCatalog>({version:1,defaultId:'server-default',presets:[apiInitial]});
    const [filters,setFilters]=useState<AdvancedFilterState>({version:1,search:'',filters:[]});
    const [result,setResult]=useState('');
    const modules=useMemo(()=>[...MiniModules,
        createAdvancedFilteringModule({state:filters,onChange:setFilters}),
        createFormattingModule({headless:true,state:{version:1,columns:[{columnId:'price',format:'rubles'}]}}),
        createPresetModule({headless:true,catalog,onChange:setCatalog,apiRef:api,onApply:r=>setResult(JSON.stringify(r))}),
    ],[catalog,filters]);
    return <><button type="button" onClick={()=>{const p=api.current?.capture('Черновик');if(p)api.current?.setCatalog({...catalog,presets:[...catalog.presets,p]});}}>Сохранить через API</button>
        <button type="button" onClick={()=>api.current?.apply(apiInitial)}>Применить через API</button>
        <output aria-label="Каталог API">{catalog.presets.length}</output><output aria-label="Результат API">{result}</output>
        <Grid rows={rows} columns={columns} getRowId={getId} modules={modules} ariaLabel="Preset API"/>
    </>;
}
type LayoutRow=Row & {children?:LayoutRow[]};
const layoutColumns:GridColumn<LayoutRow>[]=columns;
const rowLayoutDemo=createRowLayoutModule<LayoutRow>({storageKey:'painlessgrid.demo.row-layout.v1',getChildren:r=>r.children});
const rowLayoutModules=[...MiniModules,RowSelectionModule,RangeSelectionModule,KeyboardModule,ClipboardModule,ContextMenuModule,SettingsHostModule,rowLayoutDemo,persistedAnalytics,persistedPresets];
const layoutRows:LayoutRow[]=Array.from({length:1000},(_,id)=>({id,brand:id%2?'Beta':'Alpha',price:id,date:new Date(2026,0,1),...(id<10?{children:[{id:10000+id,brand:'Detail',price:99,date:new Date(2026,0,1)}]}:{})}));
export function MiniDemo() {
    const [count, setCount] = useState(1000);
    const [mini, setMini] = useState(true);
    const [excel, setExcel] = useState(false);
    const [rowSelection, setRowSelection] = useState(false);
    const [rangeSelection, setRangeSelection] = useState(false);
    const [keyboard, setKeyboard] = useState(false);
    const [clipboard, setClipboard] = useState(false);
    const [layout, setLayout] = useState(false);
    const [menus,setMenus] = useState(false);
    const [settings,setSettings] = useState(false);
    const [minimalSettings,setMinimalSettings]=useState(false);
    const [advanced,setAdvanced]=useState(false);
    const [formatting,setFormatting]=useState(false);
    const [analytics,setAnalytics]=useState(false);
    const [pivot,setPivot]=useState(false);
    const [charts,setCharts]=useState(false);
    const [presets,setPresets]=useState(false);
    const [editing,setEditing]=useState(false);
    const [formulas,setFormulas]=useState(false);
    const [remoteFormulas,setRemoteFormulas]=useState(false);
    const formulaModule=useFormulaModule({storageKey:'painlessgrid.demo.formulas.v1',...(formulas&&remoteFormulas?{schemaSource:modularSchemaSource}: {})});
    const [wide, setWide] = useState(false);
    const [controlled, setControlled] = useState<ReadonlySet<RowId>>(() => new Set());
    const controlledModule = useMemo(() => createRowSelectionModule({ selectedIds: controlled, onSelectedIdsChange: setControlled }), [controlled]);
    const shownColumns = useMemo(() => [...columns,...((advanced||pivot)?[dateColumn]:[]),...(wide?Array.from({ length: 60 }, (_, i): GridColumn<Row> => ({
        id: 'extra' + i, header: 'Доп. ' + i, category: 'Дополнительно', width: 110, getValue: row => row.id + i,
    })):[])], [wide,advanced,pivot]);
    const activeModules = useMemo(() => [
        ...(mini ? (excel ? withExcel : standard) : (excel ? [ExcelModule] : [])),
        ...(layout ? [persistedLayout] : []), ...(rowSelection ? [RowSelectionModule] : []), ...(rangeSelection ? [RangeSelectionModule] : []),
        ...(keyboard ? [KeyboardModule] : []), ...(clipboard ? [ClipboardModule] : []), ...(menus?[ContextMenuModule]:[]), ...(settings?[minimalSettings?SettingsHostModule:persistedSettings]:[]), ...(advanced?[persistedFilters]:[]), ...(formatting?[persistedFormatting]:[]), ...(analytics?[persistedAnalytics]:[]), ...(editing?[EditingModule]:[]), ...(formulas?[formulaModule]:[]), ...(pivot?[persistedPivot]:[]), ...(charts?[persistedChart]:[]), ...(presets?[persistedPresets]:[]),
    ], [mini, excel, rowSelection, rangeSelection, keyboard, clipboard, layout, menus, settings, minimalSettings, advanced, formatting,analytics,editing,formulas,formulaModule,pivot,charts,presets]);
    const otherModules = useMemo(() => [...MiniModules, ...(layout ? [ColumnLayoutModule] : []), ...(rowSelection ? [controlledModule] : []),
        ...(rangeSelection ? [RangeSelectionModule] : []), ...(keyboard ? [KeyboardModule] : []),
        ...(clipboard ? [ClipboardModule] : []), ...(menus?[ContextMenuModule]:[]), ...(settings?[minimalSettings?SettingsHostModule:SettingsModule]:[]), ...(advanced?[AdvancedFilteringModule]:[]), ...(formatting?[FormattingModule]:[]), ...(analytics?[AnalyticsModule]:[]), ...(editing?[EditingModule]:[]), ...(formulas?[FormulaModule]:[]),...(pivot?[PivotModule]:[]),...(charts?[ChartModule]:[]),...(presets?[PresetModule]:[])], [rowSelection, controlledModule, rangeSelection, keyboard, clipboard, layout, menus, settings, minimalSettings, advanced, formatting,analytics,editing,formulas,pivot,charts,presets]);
    const rows = useMemo(() => Array.from({ length: count }, (_, id): Row => ({
        id, brand: id % 2 ? 'Beta' : 'Alpha', price: (id * 17) % 103, date:new Date(Date.UTC(2026,0,1+id%31)),
    })), [count]);
    const otherRows=useMemo(()=>rows.slice(0,10),[rows]);
    if(new URLSearchParams(location.search).has('treeData'))return <TreeDemo/>;
    if(new URLSearchParams(location.search).has('modularWorker'))return <WorkerDemo/>;
    if(new URLSearchParams(location.search).has('dataSource'))return <><a href="?mini">← Модули</a><DataSourceDemo/></>;
    if(new URLSearchParams(location.search).has('rowLayout'))return <><a href="?mini">← Модули</a><Grid rows={layoutRows} columns={layoutColumns} getRowId={getId} modules={rowLayoutModules} ariaLabel="Row layout"/></>;
    if(new URLSearchParams(location.search).has('presetApi'))return <PresetApiDemo rows={otherRows}/>;
    if(new URLSearchParams(location.search).has('headless'))return <Grid rows={rows.slice(0,10)} columns={columns} getRowId={getId} modules={headlessModules} ariaLabel="Headless"/>;
    return <section>
        <div className="demo-head"><div><h1>Модульный PainlessGrid</h1><p>Один Grid, независимые модули. <a href="?mini&dataSource">Серверный источник</a></p></div>
        <div className="demo-controls">
            <label><input type="checkbox" checked={mini} onChange={e => setMini(e.target.checked)} /> Mini</label>
            <label><input type="checkbox" checked={excel} onChange={e => setExcel(e.target.checked)} /> Excel-модуль</label>
            <label><input type="checkbox" checked={rowSelection} onChange={e => setRowSelection(e.target.checked)} /> Выбор строк</label>
            <label><input type="checkbox" checked={rangeSelection} onChange={e => setRangeSelection(e.target.checked)} /> Диапазон</label>
            <label><input type="checkbox" checked={keyboard} onChange={e => setKeyboard(e.target.checked)} /> Клавиатура</label>
            <label><input type="checkbox" checked={clipboard} onChange={e => setClipboard(e.target.checked)} /> Копирование</label>
            <label><input type="checkbox" checked={layout} onChange={e => setLayout(e.target.checked)} /> Управление колонками</label>
            <label><input type="checkbox" checked={menus} onChange={e=>{setMenus(e.target.checked);if(!e.target.checked&&!settings)setAnalytics(false);}}/> Контекстное меню</label>
            <label><input type="checkbox" checked={settings} onChange={e=>{setSettings(e.target.checked);if(!e.target.checked){setMinimalSettings(false);setFormatting(false);setFormulas(false);setRemoteFormulas(false);setPivot(false);setCharts(false);setPresets(false);if(!menus)setAnalytics(false);}}}/> Настройки</label>
            <label><input type="checkbox" checked={minimalSettings} onChange={e=>{setMinimalSettings(e.target.checked);if(e.target.checked)setSettings(true);}}/> Минимальные настройки</label>
            <label><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/> Расширенные фильтры</label>
            <label><input type="checkbox" checked={formatting} onChange={e=>{setFormatting(e.target.checked);if(e.target.checked)setSettings(true);}}/> Оформление</label>
            <label><input type="checkbox" checked={analytics} onChange={e=>{setAnalytics(e.target.checked);if(e.target.checked&&!settings&&!menus)setSettings(true);}}/> Итоги и группировка</label>
            <label><input type="checkbox" checked={editing} onChange={e=>setEditing(e.target.checked)}/> Редактирование</label>
            <label><input type="checkbox" checked={formulas} onChange={e=>{setFormulas(e.target.checked);if(e.target.checked)setSettings(true);else setRemoteFormulas(false);}}/> Формулы</label>
            <label><input type="checkbox" checked={remoteFormulas} onChange={e=>{setRemoteFormulas(e.target.checked);if(e.target.checked){setFormulas(true);setSettings(true);}}}/> Серверная схема</label>
            <label><input type="checkbox" checked={presets} onChange={e=>{setPresets(e.target.checked);if(e.target.checked)setSettings(true);}}/> Пресеты</label>
            <label><input type="checkbox" checked={charts} onChange={e=>{setCharts(e.target.checked);if(e.target.checked)setSettings(true);}}/> Графики</label>
            <label><input type="checkbox" checked={pivot} onChange={e=>{setPivot(e.target.checked);if(e.target.checked)setSettings(true);}}/> Сводная</label>
            <label><input type="checkbox" checked={wide} onChange={e => setWide(e.target.checked)} /> 63 столбца</label>
            <label>Строки <select aria-label="Строки Mini" value={count} onChange={e => setCount(Number(e.target.value))}>
                <option value={0}>0</option><option value={10}>10</option><option value={1000}>1000</option><option value={100000}>100000</option>
            </select></label>
            <a href="?mini&amp;rowLayout">Макет строк</a>
            <a href="?mini&amp;modularWorker">Web Worker</a>
            <a href="?mini&amp;treeData">Дерево</a>
            <a href="?local">Полный грид</a>
        </div></div>
        <Grid rows={rows} columns={shownColumns} getRowId={getId} modules={activeModules} ariaLabel="Mini" />
        <h2>Независимый экземпляр</h2>
        {rowSelection && <button type="button" onClick={() => setControlled(new Set([3]))}>Выбрать ID 3 программно</button>}
        <Grid rows={otherRows} columns={columns} getRowId={getId} modules={otherModules} ariaLabel="Другой Mini" style={{ height: 190 }} />
    </section>;
}
