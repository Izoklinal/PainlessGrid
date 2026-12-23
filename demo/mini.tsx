import { useMemo, useState } from 'react';
import { Grid } from '../src/base.js';
import type { GridColumn, GridModule } from '../src/base.js';
import { MiniModules } from '../src/presets/mini.js';
import { ExcelModule } from '../src/modules/excel.js';
import { RowSelectionModule, createRowSelectionModule } from '../src/modules/row-selection.js';
import { RangeSelectionModule } from '../src/modules/range-selection.js';
import { KeyboardModule } from '../src/modules/keyboard.js';
import { ColumnLayoutModule, createColumnLayoutModule } from '../src/modules/column-layout.js';
import { ContextMenuModule } from '../src/modules/context-menu.js';
import { SettingsModule, createSettingsModule } from '../src/modules/settings.js';
import { AdvancedFilteringModule, createAdvancedFilteringModule } from '../src/modules/advanced-filtering.js';
import { ClipboardModule } from '../src/modules/clipboard.js';
import type { RowId } from '../src/base.js';

type Row = { id: number; brand: string; price: number; date: Date };
const columns: GridColumn<Row>[] = [
    { id: 'id', header: 'ID', category: 'Карточка', width: 100, getValue: row => row.id },
    { id: 'brand', header: 'Бренд', category: 'Карточка', width: 150, getValue: row => row.brand },
    { id: 'price', header: 'Цена', category: 'Метрики', width: 140, getValue: row => row.price, align: 'right' },
];
const dateColumn: GridColumn<Row> = {id:"date",header:"Дата",width:160,getValue:row=>row.date,renderCell:({row})=>row.date.toISOString().slice(0,10)};
const persistedFilters = createAdvancedFilteringModule({storageKey:"painlessgrid.demo.filters.v1"});
const getId = (row: Row) => row.id;
const CustomModule: GridModule<Row> = {
    id: 'custom',
    requires: ['status'],
    contextMenuItems: ctx => [{id:'toggle',group:'Действия',label:'Показать число строк',checked:ctx.getInteractionState('demo.count',false),
        run:()=>ctx.updateInteractionState('demo.count',false,old=>!old)}],
    settingsTabs: ctx => [{id:'custom',label:'Пример расширения',render:()=> <label>Показывать число строк <input type="checkbox" checked={ctx.getInteractionState('demo.count',false)} onChange={e=>ctx.updateInteractionState('demo.count',false,()=>e.target.checked)}/></label>}],
    renderInteractionStatus: ctx=>ctx.getInteractionState('demo.count',false)?<span>Строк в примере: {ctx.rows.length}</span>:null,
    renderStatus: ({ rows }) => <span>Сумма: {rows.reduce((sum, row) => sum + row.price, 0)}</span>,
};
const persistedLayout = createColumnLayoutModule({ storageKey: 'painlessgrid.demo.layout.v1' });
const persistedSettings = createSettingsModule({storageKey:"painlessgrid.demo.settings.v1"});
const standard = [...MiniModules, CustomModule];
const withExcel = [...standard, ExcelModule];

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
    const [advanced,setAdvanced]=useState(false);
    const [wide, setWide] = useState(false);
    const [controlled, setControlled] = useState<ReadonlySet<RowId>>(() => new Set());
    const controlledModule = useMemo(() => createRowSelectionModule({ selectedIds: controlled, onSelectedIdsChange: setControlled }), [controlled]);
    const shownColumns = useMemo(() => [...columns,...(advanced?[dateColumn]:[]),...(wide?Array.from({ length: 60 }, (_, i): GridColumn<Row> => ({
        id: 'extra' + i, header: 'Доп. ' + i, category: 'Дополнительно', width: 110, getValue: row => row.id + i,
    })):[])], [wide,advanced]);
    const activeModules = useMemo(() => [
        ...(mini ? (excel ? withExcel : standard) : (excel ? [ExcelModule] : [])),
        ...(layout ? [persistedLayout] : []), ...(rowSelection ? [RowSelectionModule] : []), ...(rangeSelection ? [RangeSelectionModule] : []),
        ...(keyboard ? [KeyboardModule] : []), ...(clipboard ? [ClipboardModule] : []), ...(menus?[ContextMenuModule]:[]), ...(settings?[persistedSettings]:[]), ...(advanced?[persistedFilters]:[]),
    ], [mini, excel, rowSelection, rangeSelection, keyboard, clipboard, layout, menus, settings, advanced]);
    const otherModules = useMemo(() => [...MiniModules, ...(layout ? [ColumnLayoutModule] : []), ...(rowSelection ? [controlledModule] : []),
        ...(rangeSelection ? [RangeSelectionModule] : []), ...(keyboard ? [KeyboardModule] : []),
        ...(clipboard ? [ClipboardModule] : []), ...(menus?[ContextMenuModule]:[]), ...(settings?[SettingsModule]:[]), ...(advanced?[AdvancedFilteringModule]:[])], [rowSelection, controlledModule, rangeSelection, keyboard, clipboard, layout, menus, settings, advanced]);
    const rows = useMemo(() => Array.from({ length: count }, (_, id): Row => ({
        id, brand: id % 2 ? 'Beta' : 'Alpha', price: (id * 17) % 103, date:new Date(Date.UTC(2026,0,1+id%31)),
    })), [count]);
    return <section>
        <div className="demo-head"><div><h1>Модульный PainlessGrid</h1><p>Один Grid, независимые модули.</p></div>
        <div className="demo-controls">
            <label><input type="checkbox" checked={mini} onChange={e => setMini(e.target.checked)} /> Mini</label>
            <label><input type="checkbox" checked={excel} onChange={e => setExcel(e.target.checked)} /> Excel-модуль</label>
            <label><input type="checkbox" checked={rowSelection} onChange={e => setRowSelection(e.target.checked)} /> Выбор строк</label>
            <label><input type="checkbox" checked={rangeSelection} onChange={e => setRangeSelection(e.target.checked)} /> Диапазон</label>
            <label><input type="checkbox" checked={keyboard} onChange={e => setKeyboard(e.target.checked)} /> Клавиатура</label>
            <label><input type="checkbox" checked={clipboard} onChange={e => setClipboard(e.target.checked)} /> Копирование</label>
            <label><input type="checkbox" checked={layout} onChange={e => setLayout(e.target.checked)} /> Управление колонками</label>
            <label><input type="checkbox" checked={menus} onChange={e=>setMenus(e.target.checked)}/> Контекстное меню</label>
            <label><input type="checkbox" checked={settings} onChange={e=>setSettings(e.target.checked)}/> Настройки</label>
            <label><input type="checkbox" checked={advanced} onChange={e=>setAdvanced(e.target.checked)}/> Расширенные фильтры</label>
            <label><input type="checkbox" checked={wide} onChange={e => setWide(e.target.checked)} /> 63 столбца</label>
            <label>Строки <select aria-label="Строки Mini" value={count} onChange={e => setCount(Number(e.target.value))}>
                <option value={0}>0</option><option value={10}>10</option><option value={1000}>1000</option><option value={100000}>100000</option>
            </select></label>
            <a href="?local">Полный грид</a>
        </div></div>
        <Grid rows={rows} columns={shownColumns} getRowId={getId} modules={activeModules} ariaLabel="Mini" />
        <h2>Независимый экземпляр</h2>
        {rowSelection && <button type="button" onClick={() => setControlled(new Set([3]))}>Выбрать ID 3 программно</button>}
        <Grid rows={rows.slice(0, 10)} columns={columns} getRowId={getId} modules={otherModules} ariaLabel="Другой Mini" style={{ height: 190 }} />
    </section>;
}
