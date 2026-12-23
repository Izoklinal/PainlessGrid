import { useCallback, useMemo, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { DataGrid, useFormulaSchema } from '../src/index.js';
import type { DataGridHandle, GridColumn, GridState, GridEdit, GridValue } from '../src/index.js';
import './style.css';
import { MiniDemo } from './mini.js';

import { brands, makeRows } from './products.js';
import type { Product } from './products.js';
import { PagedDataGrid, workerSource } from '../src/index.js';
import type { PageSource } from '../src/index.js';
declare const DEMO_WORKER: string;
const number = new Intl.NumberFormat('ru-RU');
const money = (value:number) => number.format(value) + ' ₽';
const columns: GridColumn<Product>[] = [
    { id:'id', header:'Артикул',width:122, pin:'left', category:'Карточка', getValue:r=>r.id, aggregate:false, align:'left',renderCell:({row})=>row.id },
    { id:'title', editable:true, editor:'text', validateEdit:v=>String(v??'').trim()?null:'Укажите название.', header:'Товар',width:200, category:'Карточка', getValue:r=>r.title,align:'left', renderCell:({row})=>row.title },
    { id:'brand', editable:true, editor:brands, header:'Бренд', width:116,category:'Карточка',getValue:r=>r.brand,align:'left',renderCell:({row})=><strong>{row.brand}</strong> },
    { id:'category', header:'Предмет', width:135,category:'Карточка',getValue:r=>r.category,align:'left',renderCell:({row})=>row.category },
    { id:'units', editable:true, editor:'number', validateEdit:v=>typeof v==='number' && v>=0 && Number.isInteger(v)?null:'Требуется целое неотрицательное число.', header:'Заказы',width:105,group:'Продажи',category:'Продажи',getValue:r=>r.units,align:'right',renderCell:({row})=>row.units },
    ...(['turnover','profit','spend','price'] as const).map((id,i):GridColumn<Product>=>({
        id, editable:true, editor:'number', validateEdit:v=>typeof v==='number' && (id==='profit'||v>=0)?null:'Проверьте сумму.',
        header:['Оборот','КПФ','Реклама','Цена'][i],width:133,group:i===0?'Продажи':'Финансы',category:'Финансы',
        align:'right',getValue:r=>r[id], getAutoSizeText:r=>money(r[id]),aggregate:id==='price'?'avg':'sum',renderCell:({row})=>money(row[id]),
    })),
    {id:'seller',header:'Кабинет',width:146,category:'Карточка',getValue:r=>r.seller,renderCell:({row})=>row.seller},
];
const initial: Partial<GridState> = {showRowNumbers:true, showTotals:true,groupSummaries:['turnover','profit'],
    columns:{profit:{rules:[{kind:'zero', color:'#08764f',lowColor:'#c13248',target:'text',operator:'gt',value:'0'}]},
        units:{rules:[{kind:'bar',color:'#6282e5',lowColor:'#dd2444',target:'background',operator:'gt',value:'0'}]}}};
const getId = (row:Product) => row.id;
const children = (row:Product) => row.children;
function provider(): PageSource<Product> {
    const url=URL.createObjectURL(new Blob([DEMO_WORKER],{type:'text/javascript'}));
    const worker=new Worker(url); URL.revokeObjectURL(url);
    window.addEventListener('pagehide',e=>{ if (!e.persisted) worker.terminate(); });
    return workerSource<Product>(worker);
}
const schemaMode=new URLSearchParams(location.search).has('schema');
const schemaSource=async(signal:AbortSignal)=>{
    const response=await fetch('/dynamic-schema.json',{signal});
    if(!response.ok)throw new Error('Схема недоступна');
    return response.json();
};
const isWorker=new URLSearchParams(location.search).has('worker');
const source=isWorker ? provider() : null;
function Demo() {
    const grid = useRef<DataGridHandle>(null);
    const schema=useFormulaSchema(schemaMode?schemaSource:undefined,'demo');
    const managedFormulas=schema.schema?.columns;
    const [count,setCount] = useState(10000);
    const [changes,setChanges] = useState(new Map<string,Record<string,GridValue>>());
    const base=useMemo(()=>source ? [] : makeRows(count),[count]);
    const rows = useMemo(() => {
        if (!changes.size) return base;
        const apply = (r:Product):Product => {
            const values=changes.get(r.id);
            return !values && !r.children ? r : {...r,...values,...(r.children ? {children:r.children.map(apply)} : {})};
        };
        return base.map(apply);
    },[base,changes]);
    const commit = useCallback((edits: readonly GridEdit[]) => setChanges(previous=>{
        const next=new Map(previous);
        for(const e of edits) next.set(String(e.rowId), {...next.get(String(e.rowId)), [e.columnId]: e.value});
        return next;
    }),[]);
    return <>
        <header><div className="demo-logo"><span></span><strong>PainlessGrid</strong></div><span className="demo-mark">Демонстрационные данные</span></header>
        <section>
            <div className="demo-head">
                <div><h1>Продажи товаров</h1><p>{source?'Web Worker обрабатывает 100 000 записей. Таблица получает по 100 строк.':'ПКМ открывает меню. Двойной клик по сумме включает редактирование. Enter сохраняет изменение.'}</p></div>
                <div className="demo-controls">
                {location.protocol!=='file:' && <a href={schemaMode?'?local':'?schema'}>{schemaMode?'Обычная таблица':'Динамическая схема'}</a>}
                {schemaMode && <><button type="button" onClick={schema.reload}>Обновить схему</button>
                    <span role="status">{schema.error || (schema.loading?'Загрузка схемы':'Схема загружена')}</span></>}
                <a href="?mini">Модульный грид</a>
                <a href={source?'?local':'?worker'}>{source?'Локальная таблица':'Постраничный режим'}</a>
                {!source && <label>Строк в наборе <select aria-label="Строк в наборе" value={count} onChange={e=>setCount(Number(e.target.value))}>
                    {[100,10000,100000].map(n=><option key={n} value={n}>{number.format(n)}</option>)}
                </select></label>}
                </div>
            </div>
            {source ? <PagedDataGrid managedFormulas={managedFormulas} columns={columns} source={source} getRowId={getId} rowHeight={42} defaultState={initial}
                storageKey="virtual-table.worker.7" ariaLabel="Продажи товаров" /> : <DataGrid managedFormulas={managedFormulas} rows={rows} columns={columns} getRowId={getId} getChildren={children}
                onEdit={commit} defaultState={initial} gridRef={grid} storageKey="virtual-table.demo.7"
                rowHeight={42} ariaLabel="Продажи товаров" exportFilename="sales.xlsx" />}
        </section>
    </>;
}
createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).has('mini') ? <MiniDemo /> : <Demo />);
