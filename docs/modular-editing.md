# EditingModule

Подключается отдельно, в том числе к Base без Mini, Settings, ContextMenu и RangeSelection.

```tsx
import { Grid, type GridColumn } from '@izoklinal/painlessgrid/base';
import { EditingModule, createEditingModule } from '@izoklinal/painlessgrid/editing';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/editing.css';

type Row = { id: number; price: number };
const columns: GridColumn<Row>[] = [{
    id: 'price', header: 'Цена', width: 120,
    getValue: row => row.price,
    editable: true,
    editor: 'number',
    validateEdit: value => typeof value === 'number' && value >= 0
        ? null : 'Цена должна быть неотрицательной',
    setValue: (row, value) => ({ ...row, price: Number(value) }),
}];
// rows и columns должны иметь стабильные ссылки между рендерами:
<Grid rows={rows} columns={columns} getRowId={row => row.id}
    modules={[EditingModule]} />;
```

- `editable` может быть boolean или функцией по строке. Без `getValue` и `setValue` колонка только для чтения.
- `editor`: text, number, date, boolean или список строк. `parseEdit` переопределяет преобразование, `validateEdit` возвращает ошибку или null/undefined.
- `setValue` — чистая функция: новая строка с неизменным ID, без мутаций, побочных эффектов и сетевых запросов.
- Двойной клик, F2 или Enter по выделенной ячейке открывают редактор. Enter применяет, Escape или потеря фокуса отменяют черновик. Валидация сохраняет черновик открытым.
- Ctrl/Cmd+V вставляет TSV от верхней левой ячейки диапазона. Одно значение заполняет выделение при установленном RangeSelectionModule. Ctrl/Cmd+D копирует первую строку диапазона в остальные. Строки итогов только для чтения; смешанная вставка с итогом или ячейкой только для чтения отклоняется целиком.
- Ctrl/Cmd+Z, Ctrl/Cmd+Y, Ctrl/Cmd+Shift+Z — история транзакций. Кнопки в нижней панели и команды в ContextMenu доступны при соответствующей установке.
- Редактирование происходит перед фильтрацией и сортировкой, поэтому фасеты, группировка, итоги, копирование и Excel видят изменённые данные. Состояние изолировано между экземплярами.
- По умолчанию до 50 транзакций в истории. Сам массив обновляется иммутабельно; неизменённые строки сохраняют ссылки.

## Синхронизация с приложением

```tsx
const editing = useMemo(() => createEditingModule<Row>({
    onRowsChange: (nextRows, edits, reason) => {
        setRows(nextRows); // принять именно этот массив
        // edits: {rowId, columnId, previous, value}[]
        // reason: edit | paste | fill | undo | redo
    },
    historyLimit: 100,
}), []);
```

Это локальная модель с опциональным синхронным уведомлением. Новый внешний массив, отличный от последнего принятого, сбрасывает локальные изменения и историю. Серверное асинхронное сохранение, optimistic rollback и конфликты версий не реализованы в модульной версии. Full DataGrid сохраняет прежний контракт onEdit.

## Композиция

EditingModule не требует UI-хоста: собственные редакторы, клавиатура и нижняя панель доступны всегда. С RangeSelection используются общие координаты и выбранный диапазон, с Keyboard — перемещение, с Clipboard — копирование. Подключение Analytics позволяет выбирать итоги, но никогда не редактировать их.

Новый hook `transformRows` выполняется до фильтров/сортировки. `inputRows` — исходный пропс, `sourceRows` — эффективная выборка до фильтрации, `rows` — текущая выборка. Операции взаимодействия не запускают query pipeline до коммита.
