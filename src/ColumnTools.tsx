import { useState } from 'react';
import { AGGREGATES, own } from './gridModel.js';
import type { GridState, ColumnOverride, Aggregate, FormatRule } from './gridModel.js';
import { defaultRule } from './engine/format.js';
import { patchColumns, toggleGroup } from './engine/columns.js';
import { compileFormulas } from './engine/formulas.js';
import type { Formula } from './engine/formulas.js';
import type { SettingsColumn } from './GridSettings.js';
import { GridIcon } from './GridIcon.js';

type Change = (callback: (s: GridState) => GridState) => void;
type Props = { columns: SettingsColumn[]; state: GridState; change: Change };
export const aggregates: Record<Aggregate, string> = {
    sum: 'Сумма', avg: 'Среднее', min: 'Минимум', max: 'Максимум', count: 'Количество заполненных',
    distinct: 'Количество уникальных', median: 'Медиана', weightedAvg: 'Взвешенное среднее',
};
export function GroupTools({ columns, state, change, expand }: Props & { expand: (expanded: boolean) => void }) {
    const levels = state.groupBy ?? [], summaries = state.groupSummaries ?? [];
    const update = (groupBy: string[]) => change(s => ({ ...s, groupBy }));
    const eligible = columns.filter(c => c.groupable && !levels.includes(c.id));
    return <>
        <h3>Группировка строк</h3>
        {levels.map((id, i) => <div key={id} className="dg__sort-item dg__level">
            <span>{i + 1}. {columns.find(c => c.id === id)?.label ?? id}</span>
            {[-1,1].map(offset => <button key={offset} type="button" className="dg__icon-button"
                aria-label={offset < 0 ? 'Уровень выше' : 'Уровень ниже'} disabled={!levels[i+offset]}
                onClick={() => {
                    const next = [...levels]; [next[i], next[i+offset]] = [next[i+offset], next[i]];
                    update(next);
                }}><GridIcon name={offset < 0 ? 'up' : 'down'} /></button>)}
            <button type="button" className="dg__icon-button" aria-label="Удалить уровень"
                onClick={() => update(levels.filter(key => key !== id))}><GridIcon name="close" /></button>
        </div>)}
        <select aria-label="Добавить уровень" value="" disabled={!eligible.length} onChange={e => {
            if (e.target.value) update([...levels, e.target.value]);
        }}>
            <option value="">Добавить уровень…</option>
            {eligible.map(c => <option value={c.id} key={c.id}>{c.label}</option>)}
        </select>
        {!!levels.length && <>
            <div className="dg__line dg__wrap dg__actions">
                <button type="button" onClick={() => expand(true)}>Раскрыть все</button>
                <button type="button" onClick={() => expand(false)}>Свернуть все</button>
                <button type="button" onClick={() => update([])}>Снять группировку</button>
            </div>
            <h3>Показатели в заголовках групп</h3>
            <div className="dg__visibility-list">
                {columns.filter(c => c.hasValue && !c.hidden).map(c => <label key={c.id} className="dg__visibility-item dg__check">
                    <input type="checkbox" disabled={own(state.columns,c.id)?.aggregate === false ||
                        (own(state.columns,c.id)?.aggregate === undefined && c.noAggregate)}
                        checked={summaries.includes(c.id)} onChange={e => change(s => ({ ...s,
                        groupSummaries: e.target.checked ? [...summaries, c.id] : summaries.filter(id => id !== c.id),
                    }))} /><span className="dg__visibility-label">{c.label}</span>
                </label>)}
            </div>
        </>}
    </>;
}
export function AggregateTools({ columns, state, change, current }: Props & { current: SettingsColumn }) {
    const override = own(state.columns, current.id);
    const mode = override?.aggregate;
    const weight = override?.weightColumnId ?? current.weightColumnId;
    return <div className="dg__settings-grid">
        <label className="dg__field">Расчёт итога
            <select value={mode === false ? 'off' : mode ?? ''} onChange={e => {
                const v = e.target.value;
                change(s => {
                    const next = { ...own(s.columns,current.id) };
                    if (!v) { delete next.aggregate; delete next.weightColumnId; }
                    else next.aggregate = v === 'off' ? false : v as Aggregate;
                    return { ...s, columns: { ...s.columns, [current.id]: next } };
                });
            }}>
                <option value="">По умолчанию ({current.noAggregate ? 'выкл.' : current.defaultAggregate ? aggregates[current.defaultAggregate] : 'свой расчёт'})</option>
                <option value="off">Не считать</option>
                {AGGREGATES.map(a => <option value={a} key={a}>{aggregates[a]}</option>)}
            </select>
        </label>
        {(mode ?? current.defaultAggregate) === 'weightedAvg' && <label className="dg__field">Колонка весов
            <select value={weight ?? ''} onChange={e => change(s => patchColumns(s, [current.id], { weightColumnId: e.target.value }))}>
                <option value="">Выберите колонку…</option>
                {columns.filter(c => c.hasValue).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
        </label>}
    </div>;
}

export function BatchTools({ columns, state, change, fit }: Props & { fit: (ids: string[]) => void }) {
    const [ids, setIds] = useState<Set<string>>(new Set());
    const [query, setQuery] = useState('');
    const [width, setWidth] = useState('140');
    const items = columns.filter(c => [c.label, c.category, c.group].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
    const selected = columns.filter(c => ids.has(c.id));
    const patch = (p: ColumnOverride) => change(s => patchColumns(s, selected.filter(c =>
        p.hidden !== undefined ? c.hideable : p.width !== undefined ? c.resizable : true).map(c => c.id),p));
    const groups = [...new Set(columns.map(c => c.group).filter((s): s is string => !!s))];
    return <>
        <h3>Массовое изменение колонок</h3>
        <input type="search" aria-label="Поиск колонок" value={query} placeholder="Колонка, категория или группа" onChange={e => setQuery(e.target.value)} />
        <div className="dg__line dg__wrap dg__actions">
            <button type="button" onClick={() => setIds(new Set([...ids, ...items.map(c => c.id)]))}>Выбрать найденные</button>
            <button type="button" onClick={() => setIds(new Set())}>Снять все</button>
            <span className="dg__muted">Выбрано {selected.length}</span>
        </div>
        <div className="dg__visibility-list">{items.map(c =>
            <label key={c.id} className="dg__visibility-item dg__check" title={c.label}>
                <input type="checkbox" checked={ids.has(c.id)} onChange={() => {
                    const next = new Set(ids); if (!next.delete(c.id)) next.add(c.id); setIds(next);
                }} /><span className="dg__visibility-label">{c.label}</span>
            </label>)}
        </div>
        <fieldset className="dg__batch" disabled={!selected.length}>
            <div className="dg__line dg__wrap">
                <input type="number" aria-label="Общая ширина" min={48} max={1200} value={width} onChange={e => setWidth(e.target.value)} />
                <button type="button" disabled={Number(width) < 48 || Number(width) > 1200} onClick={() => patch({ width: Math.round(Number(width)) })}>Применить ширину</button>
                <button type="button" onClick={() => fit(selected.map(c => c.id))}>Автоширина</button>
            </div>
            <div className="dg__line dg__wrap">
                <button type="button" onClick={() => patch({ hidden: false })}>Показать</button>
                <button type="button" onClick={() => patch({ hidden: true })}>Скрыть</button>
                <button type="button" onClick={() => patch({ pin: 'left' })}>Закрепить слева</button>
                <button type="button" onClick={() => patch({ pin: 'right' })}>Справа</button>
                <button type="button" onClick={() => patch({ pin: null })}>Открепить</button>
            </div>
        </fieldset>
        {!!groups.length && <><h3>Группы колонок</h3>
            {groups.map(name => <div className="dg__sort-item" key={name}>
                <span>{name}</span>
                <button type="button" onClick={() => change(s => toggleGroup(s,name))}>
                    {state.collapsedGroups?.includes(name) ? 'Развернуть' : 'Свернуть'}
                </button>
            </div>)}
        </>}
    </>;
}

const kinds = { condition: 'По условию', scale: 'От минимума к максимуму', zero: 'По знаку', bar: 'Полоса в ячейке', top: 'Наибольшие N', bottom: 'Наименьшие N' };
const conditions = { gt: 'Больше', gte: 'Не меньше', lt: 'Меньше', lte: 'Не больше', equals: 'Равно', notEquals: 'Не равно',
    between: 'Между', contains: 'Содержит', empty: 'Пусто', notEmpty: 'Не пусто' };

export function FormatTools({ columns, state, change, current }: Props & { current: SettingsColumn }) {
    const override = own(state.columns,current.id) ?? {};
    const rules = override.rules ?? [];
    const save = (next: ColumnOverride) => change(s => ({ ...s, columns: { ...s.columns, [current.id]: next } }));
    const edit = (index: number, patch: Partial<FormatRule>) =>
        save({ ...override, rules: rules.map((r,i) => i === index ? { ...r, ...patch } : r) });
    return <>
        <div className="dg__settings-grid">
            <label className="dg__field">Формат значения
                <select value={override.format ?? ''} onChange={e => {
                    const next = { ...override };
                    if (!e.target.value) delete next.format; else next.format = e.target.value as NonNullable<ColumnOverride['format']>;
                    save(next);
                }}>
                    <option value="">Исходный вид</option><option value="number">Число</option><option value="rubles">Рубли</option>
                    <option value="percent">Проценты (10 → 10 %)</option><option value="date">Дата</option>
                </select>
            </label>
            {override.format && override.format !== 'date' && <label className="dg__field">Знаков после запятой
                <select value={override.decimals ?? 2} onChange={e => save({ ...override, decimals: Number(e.target.value) })}>
                    {Array.from({length:9},(_,i) => <option key={i}>{i}</option>)}
                </select>
            </label>}
        </div>
        <h3>Условное форматирование</h3>
        {rules.map((r,i) => {
            const empty = ['empty','notEmpty'].includes(r.operator);
            const compare = !empty && r.operator !== 'between' && r.operator !== 'contains';
            return <section className="dg__rule" key={i}>
                <div className="dg__line">
                    <select aria-label="Вид правила" value={r.kind} onChange={e => { const kind = e.target.value as FormatRule['kind']; edit(i,{kind,...((kind==='top'||kind==='bottom') && Number(r.value)<1 ? {value:'10'} : {})}); }}>
                        {Object.entries(kinds).map(([v,label]) => <option key={v} value={v}>{label}</option>)}
                    </select>
                    <button className="dg__icon-button" type="button" aria-label="Удалить правило" onClick={() => save({ ...override, rules: rules.filter((_,index) => index !== i) })}><GridIcon name="close" /></button>
                </div>
                {r.kind === 'condition' && <>
                    <div className="dg__line">
                        <select aria-label="Оператор" value={r.operator} onChange={e => edit(i,{operator:e.target.value as FormatRule['operator'], compareTo:''})}>
                            {Object.entries(conditions).map(([v,label]) => <option key={v} value={v}>{label}</option>)}
                        </select>
                        {compare && <select aria-label="С чем сравнить" value={r.compareTo ?? ''} onChange={e => edit(i,{compareTo:e.target.value})}>
                            <option value="">Со значением</option>
                            {columns.filter(c => c.hasValue && c.id !== current.id).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                        </select>}
                    </div>
                    {!empty && !r.compareTo && <div className="dg__line">
                        <input aria-label="Порог" value={r.value} onChange={e => edit(i,{value:e.target.value})} />
                        {r.operator === 'between' && <input aria-label="Верхний порог" value={r.second ?? ''} onChange={e => edit(i,{second:e.target.value})} />}
                    </div>}
                </>}
                {(r.kind === 'top' || r.kind === 'bottom') && <label className="dg__field">Количество значений
                    <input type="number" min={1} value={r.value} onChange={e => edit(i,{value:e.target.value})} />
                </label>}
                <div className="dg__line">
                    {r.kind !== 'bar' && <select aria-label="Применить к" value={r.target} onChange={e => edit(i,{target:e.target.value as FormatRule['target']})}>
                        <option value="background">Фон</option><option value="text">Текст</option>
                    </select>}
                    {['bar','scale','zero'].includes(r.kind) && <label className="dg__line">{r.kind === 'scale' ? 'Мин.' : 'Минус'}
                        <input type="color" value={r.lowColor} onChange={e => edit(i,{lowColor:e.target.value})} /></label>}
                    <label className="dg__line">{r.kind === 'scale' ? 'Макс.' : ['zero','bar'].includes(r.kind) ? 'Плюс' : 'Цвет'}
                        <input type="color" value={r.color} onChange={e => edit(i,{color:e.target.value})} /></label>
                </div>
            </section>;
        })}
        <button type="button" onClick={() => save({ ...override, rules: [...rules, defaultRule()] })}>+ Правило</button>
    </>;
}

export function FormulaTools({ columns, state, change }: Props) {
    const [target,setTarget] = useState('');
    const [label,setLabel] = useState('');
    const [expression,setExpression] = useState('');
    const [message,setMessage] = useState('');
    const formulas = state.formulas ?? [];
    const select = (f?: Formula) => {
        setTarget(f?.id ?? ''); setLabel(f?.label ?? ''); setExpression(f?.expression ?? ''); setMessage('');
    };
    const source = columns.filter(c => !c.calculated).map(c => ({ id:c.id, width:c.width, ...(c.hasValue ? {getValue: () => 0} : {}) }));
    const errors = compileFormulas(source, formulas).errors;
    function save() {
        let id = target || 'calc:1';
        let serial = 1;
        if (!target) while (columns.some(c => c.id === id) || formulas.some(f => f.id === id)) id = 'calc:' + ++serial;
        const formula = { id, label:label.trim(), expression:expression.trim() };
        const next = target ? formulas.map(f => f.id === id ? formula : f) : [...formulas, formula];
        const issue = compileFormulas(source, next).errors.get(id);
        if (issue) { setMessage(issue); return; }
        change(s => ({ ...s, formulas: next }));
        select();
    }
    function remove(id: string) {
        if (formulas.some(f => f.id !== id && f.expression.includes('[' + id + ']'))) {
            setMessage('На эту колонку ссылается другая формула. Сначала измените её.'); return;
        }
        change(s => {
            const columns = { ...s.columns }, filters = { ...s.filters };
            delete columns[id]; delete filters[id];
            for (const [key, config] of Object.entries(columns)) {
                if (config.rules?.some(r => r.compareTo === id)) columns[key] = { ...config, rules:config.rules.filter(r => r.compareTo !== id) };
                if (config.weightColumnId === id) columns[key] = { ...columns[key], weightColumnId: '' };
            }
            return { ...s, columns, filters, order:s.order.filter(k => k !== id), sort:s.sort.filter(r => r.columnId !== id),
                formulas:formulas.filter(f => f.id !== id), groupBy:(s.groupBy ?? []).filter(k => k !== id),
                groupSummaries:(s.groupSummaries ?? []).filter(k => k !== id) };
        });
        select();
    }
    return <>
        <h3>Вычисляемые колонки</h3>
        {formulas.map(f => <div key={f.id} className="dg__level dg__sort-item">
            <button type="button" className="dg__column-label" onClick={() => select(f)}>{f.label} · {f.expression}</button>
            {errors.has(f.id) && <small>{errors.get(f.id)}</small>}
            <button type="button" className="dg__icon-button" aria-label={'Удалить ' + f.label} onClick={() => remove(f.id)}><GridIcon name="close" /></button>
        </div>)}
        <h3>{target ? 'Изменить формулу' : 'Новая формула'}</h3>
        <label className="dg__field">Название колонки<input value={label} onChange={e => setLabel(e.target.value)} /></label>
        <label className="dg__field">Вставить ссылку
            <select value="" onChange={e => { if (e.target.value) setExpression(expression + '[' + e.target.value + ']'); }}>
                <option value="">Выберите колонку…</option>
                {columns.filter(c => c.hasValue && c.id !== target && !c.id.includes(']')).map(c =>
                    <option key={c.id} value={c.id}>{c.label} [{c.id}]</option>)}
            </select>
        </label>
        <label className="dg__field">Выражение
            <textarea rows={3} value={expression} placeholder="[profit] / [turnover] * 100" onChange={e => setExpression(e.target.value)} />
        </label>
        <p className="dg__muted">Доступны +, −, *, / и скобки. Пустое значение или деление на ноль даёт прочерк.</p>
        {message && <p role="alert">{message}</p>}
        <div className="dg__line">
            <button type="button" className="dg__primary" disabled={!label.trim() || !expression.trim()} onClick={save}>{target ? 'Сохранить формулу' : 'Добавить колонку'}</button>
            {target && <button type="button" onClick={() => select()}>Отмена</button>}
        </div>
    </>;
}
