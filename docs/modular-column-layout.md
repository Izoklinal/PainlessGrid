# Управление колонками (модуль ColumnLayoutModule)

Подключается независимо от Mini. Не требует сортировки, фильтров, выбора строк
или ResizingModule. Не меняет DataGrid/PagedDataGrid.

```tsx
import { Grid, type GridColumn } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { createColumnLayoutModule } from '@izoklinal/painlessgrid/column-layout';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/column-layout.css';

type Row = { id: number; brand: string; profit: number };
const columns: GridColumn<Row>[] = [
    { id: 'id', header: 'Артикул', category: 'Карточка', width: 120, hideable: false, getValue: r => r.id },
    { id: 'brand', header: 'Бренд', category: 'Карточка', width: 160, getValue: r => r.brand },
    { id: 'profit', header: 'Прибыль', category: 'Метрики', width: 140, getValue: r => r.profit },
];
const getId = (row: Row) => row.id;
const modules = [...MiniModules, createColumnLayoutModule({ storageKey: 'analytics.profit.columns.v1' })];
export function Report({rows}: {rows: readonly Row[]}) {
    return <Grid rows={rows} columns={columns} getRowId={getId} modules={modules} />;
}
```

## Возможности

- Кнопка «Колонки»: поиск по названию, идентификатору и категории, видимость
  отдельных столбцов, категорий целиком, показать все, возврат к исходным
  определениям, закрепление слева/справа/снятие закрепления и изменение порядка
  кнопками раньше/позже (в том числе с клавиатуры).
- Перетаскивание за заголовок. Обычный клик по кнопке сортировки остаётся
  сортировкой, движение от 5 px начинает drag. Полоса изменения ширины и
  пользовательские интерактивные элементы не запускают drag.
- Под курсором находится снимок видимых ячеек столбца. Смежные колонки
  анимированно смещаются в предполагаемые позиции. Перетаскивание на закреплённый
  столбец переносит источник в эту же область. Escape, потеря фокуса,
  pointercancel или отпускание вне области таблицы отменяют жест.
- Автопрокрутка у границ прокручиваемой области позволяет переносить колонку к
  данным за пределами исходного viewport. Виртуализация обеих осей сохраняется.
- Служебная колонка выбора строк остаётся первой среди закреплённых слева,
  не отображается в настройках и не входит в экспорт.
- Свойство category относится к списку настроек, group — к объединённому
  заголовку VirtualTable (включается showGroups). Если category отсутствует,
  список использует group как категорию. Перестановка отдельных колонок может
  разделить объединённый заголовок на несколько смежных частей.
- hideable: false запрещает скрытие, resizable: false запрещает изменение
  ширины. Через UI нельзя скрыть последний видимый столбец данных.
  Исходная схема, в которой все колонки помечены hidden, допустима.
- При совместной работе с ResizingModule ширина сохраняется в одном layout state.
  Подключение модуля управления колонками после самостоятельного resizing
  использует layout state вместо прежней локальной карты ширин. Отключение
  возвращает прежнее независимое состояние ResizingModule.

## Конфигурация

`ColumnLayoutModule` — без постоянного хранения. Фабрика
`createColumnLayoutModule({ storageKey, initialState, state, onChange, onStorageError })`
создаёт экземпляр с опциями. Указывайте уникальный storageKey для разных таблиц;
без него каждый mounted Grid использует собственное состояние.

```ts
type ColumnLayoutState = {
    version: 1;
    order: readonly string[];
    overrides: readonly {
        id: string;
        hidden?: boolean;
        pin?: 'left' | 'right' | null;
        width?: number;
    }[];
};
```

- Порядок, видимость, pin и width хранятся по стабильным ID, а не позициям.
  Новые колонки дополняют сохранённый порядок, отсутствующие игнорируются при
  построении. Настройки прежних ID сохраняются для возможного возврата колонок.
- pin: null снимает закрепление, отсутствие поля использует исходное значение.
  Width ограничен диапазоном 48–1200px для пользовательских изменений.
  Установленная ширина выключает grow; сброс восстанавливает исходное.
- В неконтролируемом режиме storageKey включает чтение при создании фабрики
  и запись при изменениях. Невалидный JSON/версия или недоступное чтение
  используют initialState/исходную схему. Ошибка записи не мешает таблице
  функционировать, при необходимости передайте onStorageError.
  Синхронизация между вкладками/экземплярами с одинаковым ключом не реализована.
  Для SSR используйте controlled state или создавайте persistent-фабрику на клиенте.
- В управляемом режиме передайте state и onChange; приложение отвечает за
  сохранение состояния (включая запись на сервер). Автоматическая запись в
  localStorage не выполняется.

```tsx
import { useMemo, useState } from 'react';
import { createColumnLayoutModule, type ColumnLayoutState } from '@izoklinal/painlessgrid/column-layout';
const [layout, setLayout] = useState<ColumnLayoutState>({ version: 1, order: [], overrides: [] });
const modules = useMemo(() => [...MiniModules,
    createColumnLayoutModule({ state: layout, onChange: setLayout }),
], [layout]);
// modules передаётся в Grid. layout сериализуется JSON.stringify(layout).
```

Функции readColumnLayout, applyColumnLayout, moveLayoutColumn, patchColumnLayout
из `/core` не зависят от React или DOM; readColumnLayout следует применять
к конфигурации из внешних источников.

## Совместимость и ограничения

Фильтры и сортировки остаются активными при скрытии соответствующих колонок.
Excel, Clipboard, RangeSelection и Status используют финальный логический
layout. Выделение хранит ID концов диапазона и перестраивает прямоугольник
между этими концами при изменении порядка. Скрытый конец временно убирает
диапазон; служебные колонки не включаются в данные.

Responsive unpin VirtualTable продолжает освобождать место для прокрутки
на узких экранах без изменения сохранённой конфигурации. Дроп на закреплённую
область использует заданный pin целевого столбца. Объединённые заголовки
перестраиваются при отпускании, не являются отдельной draggable единицей.
Drag протестирован мышью; полная touch/pen-матрица не проверена.

Состояние макета не меняется на каждом pointermove: preview использует текущую
геометрию VirtualTable и отдельное UI-состояние; реальные колонки обновляются
однократно при commit. При окончательном применении настроек текущее ядро
повторно вычисляет query pipeline. Общие пресеты всей таблицы и интерфейс
централизованных настроек будут отдельным этапом. Не мигрируйте сложные
аналитические таблицы с полного DataGrid без интеграционных тестов.
