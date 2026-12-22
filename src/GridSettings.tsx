import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { GridSettingsTab } from './gridTypes.js';
import { AggregateTools, GroupTools, BatchTools, FormatTools, FormulaTools } from './ColumnTools.js';
import { FacetPicker } from './FacetPicker.js';
import type { Facet } from './engine/columns.js';
import { createPortal } from 'react-dom';
import { GridIcon } from './GridIcon.js';
import { SizeField } from './SizeField.js';
import { pinGridRow, activeFilter, emptyFilter, own, OPERATORS, parsePreset, presetFile, readGridState } from './gridModel.js';
import type { ColumnFilter, ColumnOverride, FilterOperator, GridState, GridPreset } from './gridModel.js';

export interface SettingsColumn {
    id: string;
    label: string;
    width: number;
    pin?: 'left' | 'right' | undefined;
    hidden?: boolean | undefined;
    group?: string | undefined;
    category?: string | undefined;
    hasValue: boolean;
    groupable: boolean;
    calculated: boolean;
    noAggregate: boolean;
    weightColumnId: string | undefined;
    defaultAggregate: import('./gridModel.js').Aggregate | undefined;
    canFilter: boolean;
    canSort: boolean;
    hideable: boolean;
    resizable: boolean;
}
type Change = (callback: (state: GridState) => GridState) => void;

const operatorLabels: Record<FilterOperator, string> = {
    contains: 'Содержит', startsWith: 'Начинается с', equals: 'Равно',
    notEquals: 'Не равно', gt: 'Больше', gte: 'Больше или равно',
    lt: 'Меньше', lte: 'Меньше или равно', between: 'Между',
    in: 'Один из списка', empty: 'Пусто', notEmpty: 'Не пусто',
};

export function FilterEditor({ filter, onChange }: { filter: ColumnFilter; onChange: (filter: ColumnFilter) => void }) {
    function update(index: number, patch: Partial<ColumnFilter['clauses'][number]>) {
        onChange({ ...filter, clauses: filter.clauses.map((clause, i) => i === index ? { ...clause, ...patch } : clause) });
    }
    return (
        <div className="dg__filter-editor">
            {filter.clauses.length > 1 && (
            <label className="dg__field">
                Совпадение условий
                <select value={filter.mode} onChange={e => onChange({ ...filter, mode: e.target.value === 'or' ? 'or' : 'and' })}>
                    <option value="and">Все (И)</option>
                    <option value="or">Любое (ИЛИ)</option>
                </select>
            </label>
            )}
            {filter.clauses.map((clause, index) => (
                <div className="dg__clause" key={index}>
                    <div className="dg__line">
                        <select aria-label={'Условие ' + (index + 1)}
                            value={clause.operator} onChange={e => update(index, { operator: e.target.value as FilterOperator })}>
                            {OPERATORS.map(op => <option key={op} value={op}>{operatorLabels[op]}</option>)}
                        </select>
                        <button type="button" className="dg__icon-button" aria-label="Удалить условие" onClick={() => onChange({
                            ...filter, clauses: filter.clauses.filter((_, i) => i !== index),
                        })}><GridIcon name="close" /></button>
                    </div>
                    {clause.operator !== 'empty' && clause.operator !== 'notEmpty' && (
                        clause.operator === 'in' ? (
                            <textarea aria-label="Список значений" rows={3}
                                placeholder="Каждое значение с новой строки" value={clause.value}
                                onChange={e => update(index, { value: e.target.value })} />
                        ) : (
                            <input aria-label="Значение" placeholder={clause.operator === 'between' ? 'От' : 'Значение'}
                                value={clause.value} onChange={e => update(index, { value: e.target.value })} />
                        )
                    )}
                    {clause.operator === 'between' && (
                        <input aria-label="Верхняя граница" placeholder="До" value={clause.second ?? ''}
                            onChange={e => update(index, { second: e.target.value })} />
                    )}
                </div>
            ))}
            <div className="dg__line dg__wrap">
                <button type="button"
                    onClick={() => onChange({ ...filter, clauses: [...filter.clauses, { operator: 'contains', value: '' }] })}>+ Условие</button>
                <button type="button" disabled={!filter.clauses.length && !filter.selectedKeys} onClick={() => onChange(emptyFilter())}>Очистить</button>
            </div>
        </div>
    );
}

function GroupFilterTools({columns,state,change,manual}: {columns:SettingsColumn[];state:GridState;change:Change;manual?:boolean|undefined}) {
    const levels=(state.groupBy??[]).filter(id=>columns.some(c=>c.id===id&&c.groupable));
    const filters=state.groupFilters??[];
    const [level,setLevel]=useState('');
    const [metric,setMetric]=useState('');
    const levelId=levels.includes(level)?level:(levels[0]??'');
    const eligible=columns.filter(c=>c.hasValue);
    const metricId=eligible.some(c=>c.id===metric)?metric:(eligible.find(c=>!c.noAggregate)?.id??eligible[0]?.id??'');
    const update=(index:number,filter:ColumnFilter)=>change(s=>({...s,groupFilters:(s.groupFilters??[]).map((f,i)=>i===index?{...f,filter}:f)}));
    return <>
        <h3>Фильтры по итогам групп</h3>
        <p className="dg__muted">Условия проверяются после фильтрации строк, от вложенных групп к родительским. {manual?'В постраничном режиме — только по загруженной странице.':''}</p>
        {!levels.length&&<p className="dg__muted">Сначала добавьте уровень группировки.</p>}
        {!!levels.length&&<div className="dg__settings-grid">
            <label className="dg__field">Уровень группировки<select value={levelId} onChange={e=>setLevel(e.target.value)}>
                {levels.map(id=><option key={id} value={id}>{columns.find(c=>c.id===id)?.label??id}</option>)}
            </select></label>
            <label className="dg__field">Показатель итога<select value={metricId} onChange={e=>setMetric(e.target.value)}>
                {eligible.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
            </select></label>
            <button type="button" disabled={!levelId||!metricId||filters.some(f=>f.levelId===levelId&&f.columnId===metricId)}
                onClick={()=>change(s=>({...s,groupFilters:[...(s.groupFilters??[]),{levelId,columnId:metricId,filter:{mode:'and',clauses:[{operator:'gt',value:''}]}}]}))}>+ Фильтр группы</button>
        </div>}
        {filters.map((f,i)=><section className="dg__clause" key={f.levelId+':'+f.columnId+':'+i}>
            <div className="dg__line"><strong>{columns.find(c=>c.id===f.levelId)?.label??f.levelId} · {columns.find(c=>c.id===f.columnId)?.label??f.columnId}</strong>
                <button type="button" className="dg__icon-button" aria-label="Удалить фильтр группы"
                    onClick={()=>change(s=>({...s,groupFilters:(s.groupFilters??[]).filter((_,j)=>j!==i)}))}><GridIcon name="close"/></button>
            </div>
            {!levels.includes(f.levelId)&&<small>Неактивен: уровень не используется</small>}
            <FilterEditor filter={f.filter} onChange={filter=>update(i,filter)}/>
        </section>)}
        {!!filters.length&&<button type="button" onClick={()=>change(s=>({...s,groupFilters:[]}))}>Сбросить фильтры групп</button>}
    </>;
}

export function GridDialog({ title, children, onClose, portalTarget }: { title: string; children: ReactNode; onClose: () => void; portalTarget?: HTMLElement | undefined }) {
    const ref = useRef<HTMLDivElement>(null);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        const previous = document.activeElement;
        ref.current?.focus();
        const key = (event: globalThis.KeyboardEvent) => {
            if (event.defaultPrevented) return;
            if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); }
            if (event.key === 'Tab' && ref.current) {
                const controls = Array.from(ref.current.querySelectorAll<HTMLElement>(
                    'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
                )).filter(el => el.tabIndex >= 0 && el.getClientRects().length > 0);
                if (!controls.length) { event.preventDefault(); return; }
                const first = controls[0], last = controls[controls.length - 1];
                if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            }
        };
        document.addEventListener('keydown', key);
        return () => {
            document.removeEventListener('keydown', key);
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
        };
    }, []);
    return createPortal(
        <div className="dg__backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
            <div ref={ref} className="dg__dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
                <div className="dg__dialog-head"><strong>{title}</strong><button type="button" className="dg__icon-button" aria-label="Закрыть" onClick={onClose}><GridIcon name="close" /></button></div>
                {children}
            </div>
        </div>,
        portalTarget ?? document.body,
    );
}

const TABS = [
    { id: 'table', label: 'Таблица', icon: 'table' },
    { id: 'filters', label: 'Фильтры', icon: 'filter' },
    { id: 'display', label: 'Отображение', icon: 'eye' },
    { id: 'sort', label: 'Сортировка', icon: 'sort' },
    { id: 'batch', label: 'Колонки', icon: 'columns' },
    { id: 'groups', label: 'Группировка', icon: 'groups' },
    { id: 'format', label: 'Оформление', icon: 'paint' },
    { id: 'formulas', label: 'Формулы', icon: 'formula' },
    { id: 'pivot', label: 'Сводная', icon: 'table' },
    { id: 'presets', label: 'Пресеты', icon: 'save' },
] as const;
export type SettingsTab = typeof TABS[number]['id'];

interface Props {
    managedFormulas?: readonly import('./gridModel.js').FormulaDefinition[] | undefined;
    previewFormula?: import('./ColumnTools.js').FormulaPreview | undefined;
    pivot: ReactNode; manual:boolean; customSummary?: boolean;
    customGroupSummary?: boolean;
    fit: (ids: string[]) => void;
    expand: (expanded: boolean) => void;
    facets: (id: string) => Facet[];
    initialTab?: string | undefined;
    customTabs?: readonly GridSettingsTab[] | undefined;
    portalTarget?: HTMLElement | undefined;
    presets: readonly GridPreset[];
    setPresets: (update: (previous: GridPreset[]) => GridPreset[]) => void;
    columns: SettingsColumn[];
    state: GridState;
    selectedId?: string | undefined;
    rowKey?: string | undefined;
    rowHeight: number;
    change: Change;
    move: (source: string, target: string, after?: boolean) => void;
    close: () => void;
    reset: () => void;
    exportData: () => void;
    scroll: (position: 'top' | 'bottom' | 'left' | 'right') => void;
}
export function GridSettings({ columns, state, managedFormulas, previewFormula, fit, expand, facets, pivot, manual, customSummary, customGroupSummary, selectedId, initialTab = 'table', customTabs = [], portalTarget, presets, setPresets, rowKey, rowHeight, change, move, close, reset, exportData, scroll }: Props) {
    const [selected, setSelected] = useState(selectedId ?? columns[0]?.id ?? '');
    const [facetId, setFacetId] = useState('');
    const [query, setQuery] = useState('');
    const [presetName, setPresetName] = useState('');
    const [presetMessage, setPresetMessage] = useState('');
    const importRef = useRef<HTMLInputElement>(null);
    const savePreset = (preset: GridPreset) => setPresets(previous => [...previous.filter(p => p.name !== preset.name), preset]);
    const importPreset = (preset: GridPreset) => setPresets(previous => {
        let name = preset.name, suffix = 2;
        while (previous.some(p => p.name === name)) name = preset.name + ' (' + suffix++ + ')';
        return [...previous, { ...preset, name }];
    });
    function download(preset: GridPreset) {
        const url = URL.createObjectURL(new Blob([JSON.stringify(presetFile(preset), null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url; a.download = (preset.name.replace(/[<>:"/\\|?*]/g, '_') || 'grid') + '.json';
        document.body.append(a); a.click(); a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    function grouped(items: readonly SettingsColumn[]) {
        const groups = new Map<string, SettingsColumn[]>();
        for (const c of items) {
            const key = c.category?.trim() || 'Без категории';
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key)!.push(c);
        }
        return [...groups];
    }
    const occupied = new Set<string>(TABS.map(item => item.id));
    const extraTabs = customTabs.filter(item => {
        if (!item.id || occupied.has(item.id)) return false;
        occupied.add(item.id);
        return true;
    });
    const tabs = [
        ...extraTabs.map(item => ({ id: item.id, label: item.label, icon: item.icon ?? <GridIcon name="table" /> })),
        ...TABS.map(item => ({ ...item, icon: <GridIcon name={item.icon} /> })),
    ];
    const [requestedTab, setTab] = useState(initialTab);
    const tab = tabs.some(item => item.id === requestedTab) ? requestedTab : 'table';
    const customTab = extraTabs.find(item => item.id === tab);
    const tabId = useId();
    const eligible = columns.filter(c => tab === 'filters' ? c.canFilter : tab === 'sort' ? c.canSort : tab === 'format' ? c.hasValue : true);
    const current = eligible.find(c => c.id === selected) ?? eligible[0];
    const override = current ? own(state.columns, current.id) : undefined;
    const patch = (id: string, changes: ColumnOverride) => change(s => ({
        ...s, columns: { ...s.columns, [id]: { ...own(s.columns, id), ...changes } },
    }));
    const filter = current ? own(state.filters, current.id) ?? emptyFilter() : emptyFilter();
    const setFilter = (f: ColumnFilter) => {
        if (current) change(s => ({ ...s, filters: { ...s.filters, [current.id]: f } }));
    };
    const activeGroupFilterCount=(state.groupFilters??[]).filter(f=>(state.groupBy??[]).includes(f.levelId)&&columns.some(c=>c.id===f.columnId)&&activeFilter(f.filter)).length;
    const sortIndex = state.sort.findIndex(rule => rule.columnId === current?.id);
    function sort(direction: 'asc' | 'desc' | '') {
        if (!current) return;
        change(s => {
            const previousIndex = s.sort.findIndex(rule => rule.columnId === current?.id);
            const next = s.sort.filter(rule => rule.columnId !== current?.id);
            if (direction) next.splice(previousIndex < 0 ? next.length : previousIndex, 0, { columnId: current.id, direction });
            return { ...s, sort: next };
        });
    }
    const changeHeight = (height: number | null) => change(s => s.rowHeight === height ? s : ({ ...s, rowHeight: height }));
    const columnSelect = (
        <label className="dg__field">Колонка
            <select value={current?.id ?? ''} disabled={!eligible.length} onChange={e => setSelected(e.target.value)}>
                {!eligible.length && <option value="">Нет доступных колонок</option>}
                {grouped(eligible).map(([category, items]) => <optgroup key={category} label={category}>{items.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>)}
            </select>
        </label>
    );
    const activeColumns = columns.filter(c => activeFilter(own(state.filters, c.id)));
    return (
        <GridDialog title="Настройки таблицы" onClose={close} portalTarget={portalTarget}>
            <div className="dg__settings-layout">
                <nav className="dg__settings-tabs" role="tablist" aria-label="Разделы настроек" aria-orientation="vertical">
                    {tabs.map((item, index) => (
                        <button key={item.id} id={tabId + '-' + item.id} type="button" role="tab"
                            aria-label={item.label} aria-selected={tab === item.id} aria-controls={tabId + '-panel'}
                            tabIndex={tab === item.id ? 0 : -1}
                            className={'dg__settings-tab' + (tab === item.id ? ' is-active' : '')}
                            onClick={() => setTab(item.id)}
                            onKeyDown={event => {
                                const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
                                    ['ArrowDown', 'ArrowRight'].includes(event.key) ? (index + 1) % tabs.length :
                                    ['ArrowUp', 'ArrowLeft'].includes(event.key) ? (index + tabs.length - 1) % tabs.length : -1;
                                if (next < 0) return;
                                event.preventDefault();
                                setTab(tabs[next].id);
                                document.getElementById(tabId + '-' + tabs[next].id)?.focus();
                            }}>
                            {item.icon}<span>{item.label}</span>
                            {item.id === 'filters' && activeColumns.length + activeGroupFilterCount > 0 && <small>{activeColumns.length + activeGroupFilterCount}</small>}
                            {item.id === 'sort' && state.sort.length > 0 && <small>{state.sort.length}</small>}
                        </button>
                    ))}
                </nav>
                <div key={tab} className="dg__settings-main" role="tabpanel" id={tabId + '-panel'} aria-labelledby={tabId + '-' + tab}>
                    {customTab?.content}
                    {tab === 'table' && <>
                        <h3>Размеры и прокрутка</h3>
                        <div className="dg__settings-grid">
                            <label className="dg__check"><input type="checkbox" checked={Boolean(state.showRowNumbers)} onChange={e => change(s => ({ ...s, showRowNumbers: e.target.checked }))} /> Нумерация строк</label>
                            <label className="dg__check"><input type="checkbox" checked={Boolean(state.showTotals)} onChange={e => change(s => ({ ...s, showTotals: e.target.checked }))} /> Показывать строку итогов</label>
                        </div>
                    <div className="dg__settings-grid">
                        <SizeField label="Высота строк, px" value={state.rowHeight} fallback={rowHeight}
                            min={24} max={240} allowDefault onCommit={changeHeight} />
                        <label className="dg__field">Полосы прокрутки
                            <select value={state.scrollbars} onChange={e => change(s => ({ ...s, scrollbars: e.target.value as GridState['scrollbars'] }))}>
                                <option value="auto">Авто</option><option value="always">Всегда</option><option value="hidden">Скрыты</option>
                            </select>
                        </label>
                    </div>
                    <h3>Закреплённые строки</h3>
                    {rowKey !== undefined && <div className="dg__line dg__wrap">
                        <button type="button" onClick={() => change(s => pinGridRow(s,rowKey,'top'))}>Закрепить сверху</button>
                        <button type="button" onClick={() => change(s => pinGridRow(s,rowKey,'bottom'))}>Закрепить снизу</button>
                        <button type="button" disabled={!own(state.rowPins ?? {}, rowKey)} onClick={() => change(s => pinGridRow(s,rowKey,null))}>Открепить</button>
                    </div>}
                    {!Object.keys(state.rowPins ?? {}).length && <div className="dg__muted">Нет закреплённых строк. Выберите строку через контекстное меню.</div>}
                    {Object.entries(state.rowPins ?? {}).map(([key, side]) => <div key={key} className="dg__preset-item">
                        <strong title={key}>{key.slice(key.indexOf(':') + 1)}</strong>
                        <span>{side === 'top' ? 'Сверху' : 'Снизу'}</span>
                        <button type="button" onClick={() => change(s => pinGridRow(s,key,null))}>Открепить</button>
                    </div>)}
                    {!!Object.keys(state.rowPins ?? {}).length && <button type="button" onClick={() => change(s => ({...s,rowPins:{}}))}>Открепить все строки</button>}
                    {rowKey !== undefined && (
                        <SizeField key={rowKey} label="Высота выбранной строки, px" value={own(state.rowHeights, rowKey) ?? null}
                            fallback={state.rowHeight ?? rowHeight} min={24} max={240} allowDefault
                            onCommit={height => change(s => {
                                const next = { ...s.rowHeights };
                                if (height === null) delete next[rowKey];
                                else next[rowKey] = height;
                                return { ...s, rowHeights: next };
                            })} />
                    )}
                    <div className="dg__line dg__wrap">
                        <button type="button" onClick={() => scroll('top')}>В начало ↑</button>
                        <button type="button" onClick={() => scroll('bottom')}>В конец ↓</button>
                        <button type="button" onClick={() => scroll('left')}>← Влево</button>
                        <button type="button" onClick={() => scroll('right')}>Вправо →</button>
                    </div>

                        <h3>Колонки</h3>
                        {columnSelect}
                        {current && <>
                            <div className="dg__settings-grid">
                                <label className="dg__field">Закрепление
                                    <select value={current.pin ?? ''} onChange={e => patch(current.id, { pin: (e.target.value || null) as 'left' | 'right' | null })}>
                                        <option value="">Не закреплять</option><option value="left">Слева</option><option value="right">Справа</option>
                                    </select>
                                </label>
                                <SizeField key={current.id} label="Ширина колонки, px" value={current.width} fallback={current.width}
                                    min={48} max={1200} disabled={!current.resizable}
                                    onCommit={width => { if (width !== null) patch(current.id, { width }); }} />
                            </div>
                            <div className="dg__line dg__wrap">
                                <button type="button" disabled={columns.indexOf(current) === 0}
                                    onClick={() => move(current.id, columns[columns.indexOf(current) - 1].id)}>← Переместить влево</button>
                                <button type="button" disabled={columns.indexOf(current) === columns.length - 1}
                                    onClick={() => move(current.id, columns[columns.indexOf(current) + 1].id, true)}>Переместить вправо →</button>
                            </div>
                        </>}
                    </>}
                    {tab === 'filters' && <>
                        <label className="dg__field">Поиск по таблице
                            <input type="search" value={state.search ?? ''} onChange={e => change(s => ({ ...s, search:e.target.value }))} />
                        </label>
                        <h3>Фильтры колонок</h3>
                        {columnSelect}
                        {current && <FilterEditor filter={filter} onChange={setFilter} />}
                        {!manual && current && <details className="dg__values" key={current.id} open={current.id === facetId}
                            onToggle={e => setFacetId(e.currentTarget.open ? current.id : '')}>
                            <summary>Уникальные значения</summary>
                            {current.id === facetId && <FacetPicker filter={filter} onChange={setFilter} load={() => facets(current.id)} />}
                        </details>}
                        <GroupFilterTools columns={columns} state={state} change={change} manual={manual}/>
                        <h3>Активные фильтры</h3>
                        {activeColumns.map(c => <div className="dg__sort-item" key={c.id}>
                            <button type="button" className="dg__column-label" onClick={() => setSelected(c.id)}>{c.label}</button>
                            <button type="button" className="dg__icon-button" aria-label={'Очистить ' + c.label}
                                onClick={() => change(s => ({ ...s, filters: { ...s.filters, [c.id]: emptyFilter() } }))}><GridIcon name="close" /></button>
                        </div>)}
                        {!activeColumns.length && <div className="dg__muted">Нет активных фильтров.</div>}
                        <button type="button" disabled={!activeColumns.length && !state.search && !(state.groupFilters??[]).length} onClick={() => change(s => ({ ...s, filters: {}, groupFilters: [], search:'' }))}>Очистить все фильтры</button>
                    </>}
                    {tab === 'display' && <>
                        <h3>Отображение таблицы</h3>
                        <div className="dg__settings-grid">
                            <label className="dg__check"><input type="checkbox" checked={state.showFilters} onChange={e => change(s => ({ ...s, showFilters: e.target.checked }))} /> Строка фильтров</label>
                            <label className="dg__check"><input type="checkbox" checked={state.showGroups} onChange={e => change(s => ({ ...s, showGroups: e.target.checked }))} /> Группы колонок</label>
                        </div>
                        <h3>Видимость колонок</h3>
                        <input aria-label="Найти колонку" placeholder="Найти колонку" value={query} onChange={e => setQuery(e.target.value)} />
                        <div className="dg__visibility-groups">
                            {grouped(columns.filter(c => (c.label + ' ' + (c.category ?? '')).toLocaleLowerCase().includes(query.toLocaleLowerCase()))).map(([category, items]) => (
                                <section key={category} className="dg__visibility-group">
                                    <div className="dg__category-heading"><strong>{category}</strong><small>{items.filter(c => !c.hidden).length}/{items.length}</small></div>
                                    <div className="dg__visibility-list">
                                        {items.map(c => (
                                            <label key={c.id} className={'dg__column-item dg__visibility-item' + (current?.id === c.id ? ' is-active' : '') + (!c.hideable ? ' is-locked' : '')}
                                                title={c.label}>
                                                <input type="checkbox" aria-label={'Показать ' + c.label} disabled={!c.hideable} checked={!c.hidden}
                                                    onChange={e => { setSelected(c.id); patch(c.id, { hidden: !e.target.checked }); }} />
                                                <span className="dg__visibility-label">{c.label}</span>
                                            </label>
                                        ))}
                                    </div>
                                </section>
                            ))}
                        </div>
                        {current && <>
                            <h3>Оформление колонки</h3>
                            {columnSelect}
                            <div className="dg__settings-grid">
                                <label className="dg__field">Группа
                                    <input value={current.group ?? ''} placeholder="Без группы" onChange={e => patch(current.id, { group: e.target.value })} />
                                </label>
                                <label className="dg__field">Цвет фона
                                    <div className="dg__line"><input type="color" value={override?.background || '#dbeafe'} onChange={e => patch(current.id, { background: e.target.value })} />
                                        <button type="button" onClick={() => change(s => ({ ...s, columns: { ...s.columns, [current.id]: { ...own(s.columns, current.id), background: '' } } }))}>Сброс</button></div>
                                </label>
                                <label className="dg__field">Цвет текста
                                    <div className="dg__line"><input type="color" value={override?.color || '#172554'} onChange={e => patch(current.id, { color: e.target.value })} />
                                        <button type="button" onClick={() => change(s => ({ ...s, columns: { ...s.columns, [current.id]: { ...own(s.columns, current.id), color: '' } } }))}>Сброс</button></div>
                                </label>

                            </div>
                            {current.group && (
                                <div className="dg__line dg__wrap">
                                    {[true, false].map(hidden => (
                                        <button key={String(hidden)} type="button" onClick={() => change(s => ({
                                            ...s, columns: {
                                                ...s.columns,
                                                ...Object.fromEntries(columns.filter(c => c.group === current.group && c.hideable)
                                                    .map(c => [c.id, { ...own(s.columns, c.id), hidden }])),
                                            },
                                        }))}>{hidden ? 'Скрыть группу' : 'Показать группу'}</button>
                                    ))}
                                </div>
                            )}

                        </>}
                    </>}
                    {tab === 'pivot' && pivot}
                    {tab === 'batch' && <BatchTools columns={columns} state={state} change={change} fit={fit} />}
                    {tab === 'formulas' && <FormulaTools columns={columns} state={state} change={change} managedFormulas={managedFormulas} previewFormula={previewFormula} />}
                    {tab === 'groups' && <>
                        <GroupTools columns={columns} state={state} change={change} expand={expand} customGroupSummary={Boolean(customGroupSummary)} />
                        <GroupFilterTools columns={columns} state={state} change={change} manual={manual}/>
                        <h3>Итоги по колонкам</h3>
                        {customSummary && <div className="dg__muted">Общий итог задан приложением. {customGroupSummary ? 'Итоги групп также заданы приложением.' : 'Настройки расчёта ниже относятся к группам.'}</div>}
                        <label className="dg__check dg__actions"><input type="checkbox" checked={Boolean(state.showTotals)}
                            onChange={e => change(s => ({ ...s, showTotals:e.target.checked }))} /> Строка итогов</label>
                        {!(customSummary && customGroupSummary) && <>
                            {columnSelect}
                            {current?.hasValue && <AggregateTools columns={columns} state={state} change={change} current={current} />}
                        </>}
                    </>}
                    {tab === 'format' && <>
                        <h3>Формат значения</h3>
                        {columnSelect}
                        {current && <FormatTools columns={columns} state={state} change={change} current={current} />}
                    </>}
                    {tab === 'sort' && <>
                        <h3>Сортировка колонок</h3>
                        {columnSelect}
                        {current && <label className="dg__field">Направление
                            <select value={sortIndex < 0 ? '' : state.sort[sortIndex].direction} onChange={e => sort(e.target.value as 'asc' | 'desc' | '')}>
                                <option value="">Нет</option><option value="asc">По возрастанию</option><option value="desc">По убыванию</option>
                            </select>
                        </label>}
                        <h3>Приоритет сортировки</h3>
                    {state.sort.map((rule, index) => (
                        <div className="dg__sort-item" key={rule.columnId}>
                            <span>{index + 1}. {columns.find(c => c.id === rule.columnId)?.label ?? rule.columnId} {rule.direction === 'asc' ? '↑' : '↓'}</span>
                            <button type="button" className="dg__icon-button" aria-label="Повысить приоритет" disabled={index === 0} onClick={() => change(s => {
                                const next = [...s.sort]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return { ...s, sort: next };
                            })}><GridIcon name="up" /></button>
                            <button type="button" className="dg__icon-button" aria-label="Понизить приоритет" disabled={index === state.sort.length - 1} onClick={() => change(s => {
                                const next = [...s.sort]; [next[index], next[index + 1]] = [next[index + 1], next[index]]; return { ...s, sort: next };
                            })}><GridIcon name="down" /></button>
                            <button type="button" className="dg__icon-button" aria-label="Удалить сортировку" onClick={() => change(s => ({ ...s, sort: s.sort.filter(r => r.columnId !== rule.columnId) }))}><GridIcon name="close" /></button>
                        </div>
                    ))}
                    {!state.sort.length && <div className="dg__muted">Сортировка не задана.</div>}
                    {Boolean(state.groupBy?.length) && <div className="dg__muted">Группы сортируются по итогам, а строки внутри них — по значениям. Для поля группировки используется название группы.</div>}

                        <button type="button" disabled={!state.sort.length} onClick={() => change(s => ({ ...s, sort: [] }))}>Очистить сортировку</button>
                    </>}
                    {tab === 'presets' && <>
                        <h3>Сохранить текущую конфигурацию</h3>
                        <div className="dg__line">
                            <input aria-label="Название пресета" placeholder="Название пресета" value={presetName} onChange={e => setPresetName(e.target.value)} />
                            <button type="button" disabled={!presetName.trim()} onClick={() => {
                                savePreset({ name: presetName.trim(), state: readGridState(state) });
                                setPresetMessage('Конфигурация сохранена.'); setPresetName('');
                            }}>{presets.some(p => p.name === presetName.trim()) ? 'Обновить' : 'Сохранить'}</button>
                        </div>
                        <div className="dg__line dg__wrap">
                            <button type="button" onClick={() => download({ name: presetName.trim() || 'DataGrid', state: readGridState(state) })}>Скачать текущую</button>
                            <button type="button" onClick={() => importRef.current?.click()}>Загрузить JSON</button>
                            <input ref={importRef} type="file" accept=".json,application/json" hidden
                                onChange={async event => {
                                    const file = event.target.files?.[0]; event.target.value = '';
                                    if (!file) return;
                                    try {
                                        const preset = parsePreset(JSON.parse(await file.text()));
                                        importPreset(preset); setPresetMessage('Пресет загружен. Нажмите «Применить».');
                                    } catch (error) { setPresetMessage(error instanceof Error ? error.message : 'Не удалось прочитать файл.'); }
                                }} />
                        </div>
                        {presetMessage && <div className="dg__muted" role="status">{presetMessage}</div>}
                        <h3>Сохранённые пресеты</h3>
                        {!presets.length && <div className="dg__muted">Нет сохранённых пресетов.</div>}
                        {presets.map(preset => <div className="dg__preset-item" key={preset.name}>
                            <strong title={preset.name}>{preset.name}</strong>
                            <button type="button" onClick={() => { change(() => readGridState(preset.state)); setPresetMessage('Применён: ' + preset.name); }}>Применить</button>
                            <button type="button" onClick={() => download(preset)}>Скачать</button>
                            <button type="button" className="dg__icon-button" aria-label={'Удалить ' + preset.name} onClick={() => setPresets(previous => previous.filter(p => p.name !== preset.name))}><GridIcon name="close" /></button>
                        </div>)}
                    </>}
                </div>
            </div>
            <div className="dg__dialog-foot">
                {manual && <small className="dg__muted">Аналитика по текущей странице</small>}
                {customTab ? <>
                    <button type="button" onClick={close}>Закрыть</button>
                    {customTab.footer}
                </> : <>
                    <button type="button" onClick={reset}>Сбросить настройки</button>
                    <button type="button" onClick={exportData}>Excel</button>
                    <button type="button" className="dg__primary" onClick={close}>Готово</button>
                </>}
            </div>
        </GridDialog>
    );
}
