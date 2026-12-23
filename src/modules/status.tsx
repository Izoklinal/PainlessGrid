import type { ModuleContext } from '../modular/types.js';
const number = new Intl.NumberFormat('ru-RU');
export const StatusModule = Object.freeze({
    id: 'status',
    renderStatus<T, P>({ rows, sourceRows, columns }: ModuleContext<T, P>) {
        return <>
            <span>Строк: {number.format(rows.length)}{rows.length !== sourceRows.length ? ' / ' + number.format(sourceRows.length) : ''}</span>
            <span>Столбцов: {number.format(columns.filter(c => !c.hidden).length)}</span>
        </>;
    },
});
