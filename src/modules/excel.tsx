import { useState } from 'react';
import { downloadXlsx } from '../xlsx.js';
import type { GridValue } from '../gridModel.js';
import type { ModuleContext } from '../modular/types.js';
import './excel.css';

function ExportButton({ download }: { download: () => void }) {
    const [error, setError] = useState('');
    return <><button type="button" className="pg__export" onClick={() => {
        try { download(); setError(''); }
        catch (err) { setError(err instanceof Error ? err.message : 'Ошибка экспорта'); }
    }}>Excel</button>{error && <span role="alert">{error}</span>}</>;
}

export function createExcelModule(filename = 'table.xlsx') {
    return Object.freeze({
        id: 'excel',
        renderToolbar<T, P>({ rows, columns }: ModuleContext<T, P>) {
            const visible = columns.filter(c => !c.hidden);
            const ordered = [...visible.filter(c => c.pin === 'left'), ...visible.filter(c => !c.pin), ...visible.filter(c => c.pin === 'right')];
            function* values(): Generator<GridValue[]> {
                for (const row of rows) yield ordered.map(c => c.getExportValue ? c.getExportValue(row) : c.getValue?.(row));
            }
            return <ExportButton download={() => downloadXlsx(filename, ordered.map(c => c.label ?? c.id), values())} />;
        },
    });
}
export const ExcelModule = createExcelModule();
