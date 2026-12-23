import { useMemo, useState } from 'react';
import { Grid } from '../src/base.js';
import type { GridColumn, GridModule } from '../src/base.js';
import { MiniModules } from '../src/presets/mini.js';
import { ExcelModule } from '../src/modules/excel.js';

type Row = { id: number; brand: string; price: number };
const columns: GridColumn<Row>[] = [
    { id: 'id', header: 'ID', width: 100, getValue: row => row.id },
    { id: 'brand', header: 'Бренд', width: 150, getValue: row => row.brand },
    { id: 'price', header: 'Цена', width: 140, getValue: row => row.price, align: 'right' },
];
const getId = (row: Row) => row.id;
const CustomModule: GridModule<Row> = {
    id: 'custom',
    requires: ['status'],
    renderStatus: ({ rows }) => <span>Сумма: {rows.reduce((sum, row) => sum + row.price, 0)}</span>,
};
const standard = [...MiniModules, CustomModule];
const withExcel = [...standard, ExcelModule];

export function MiniDemo() {
    const [count, setCount] = useState(1000);
    const [mini, setMini] = useState(true);
    const [excel, setExcel] = useState(false);
    const rows = useMemo(() => Array.from({ length: count }, (_, id): Row => ({
        id, brand: id % 2 ? 'Beta' : 'Alpha', price: (id * 17) % 103,
    })), [count]);
    return <section>
        <div className="demo-head"><div><h1>Модульный PainlessGrid</h1><p>Один Grid, независимые модули.</p></div>
        <div className="demo-controls">
            <label><input type="checkbox" checked={mini} onChange={e => setMini(e.target.checked)} /> Mini</label>
            <label><input type="checkbox" checked={excel} onChange={e => setExcel(e.target.checked)} /> Excel-модуль</label>
            <label>Строки <select aria-label="Строки Mini" value={count} onChange={e => setCount(Number(e.target.value))}>
                <option value={10}>10</option><option value={1000}>1000</option><option value={100000}>100000</option>
            </select></label>
            <a href="?local">Полный грид</a>
        </div></div>
        <Grid rows={rows} columns={columns} getRowId={getId} modules={mini ? (excel ? withExcel : standard) : (excel ? [ExcelModule] : [])} ariaLabel="Mini" />
        <h2>Независимый экземпляр</h2>
        <Grid rows={rows.slice(0, 10)} columns={columns} getRowId={getId} modules={MiniModules} ariaLabel="Другой Mini" style={{ height: 190 }} />
    </section>;
}
