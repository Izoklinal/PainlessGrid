# Модульный Grid

Один React-компонент, явные импорты модулей, без глобальной регистрации и без неявного импорта аналитики.
Существующий DataGrid/PainlessGrid/PagedDataGrid не изменяет контракт и остаётся вариантом для сложных таблиц; перенос его возможностей в модули — отдельный этап.

## Минимальный грид

```tsx
import { Grid, type GridColumn } from '@izoklinal/painlessgrid/base';
import '@izoklinal/painlessgrid/base.css';

type User = { id: number; login: string };
const columns: GridColumn<User>[] = [
    { id: 'id', header: 'ID', width: 90, getValue: row => row.id },
    { id: 'login', header: 'Логин', width: 180, grow: 1, getValue: row => row.login },
];
const getRowId = (row: User) => row.id;

export function Users({ rows }: { rows: readonly User[] }) {
    return <Grid rows={rows} columns={columns} getRowId={getRowId} />;
}
```

Нет обязательного renderCell: по умолчанию используется текстовое представление getValue.
Задавайте renderCell для пользовательской разметки, label — для нетекстового заголовка.
Сортировка, фильтры и экспорт используют исходное getValue/getExportValue.
Обе оси виртуализируются независимо от количества строк. Контролируйте высоту области прокрутки через style или className (по умолчанию min(65vh, 640px)).
pin, hidden, grow, group, align, rowHeight, getRowProps, prepareRow, apiRef и virtualization работают через общий VirtualTable. showGroups включает объединённые заголовки.

## Preset Mini

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';

// rows, columns, getRowId — как выше
<Grid rows={rows} columns={columns} getRowId={getRowId} modules={MiniModules} />
```

Мини — это не новый компонент, а список из четырёх модулей:

| Импорт | Экспорт | Реализованное поведение |
|---|---|---|
| /sorting | SortingModule | Цикл ASC → DESC → сброс; Shift добавляет критерий; пустые значения в конце |
| /filtering | FilteringModule | Быстрый фильтр под заголовком: регистронезависимое вхождение, между колонками AND |
| /resizing | ResizingModule | Перетаскивание края, предпросмотр линии, фиксированный размер после отпускания; стрелки на клавиатуре; Escape отменяет жест |
| /status | StatusModule | Видимое количество строк после фильтрации, общее количество и видимые колонки |
| /excel | ExcelModule, createExcelModule(filename) | Не входит в Mini. Экспорт видимых колонок и всей отфильтрованной/отсортированной плоской выборки одним листом XLSX, не только текущего viewport |

Чтобы подключить ровно одну функцию, импортируйте её напрямую, а не из Mini:

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { SortingModule } from '@izoklinal/painlessgrid/sorting';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/sorting.css';

const modules = [SortingModule];
// Grid принимает modules={modules}
```

CSS для sorting, filtering, resizing и excel поставляется отдельными entrypoint с суффиксом .css.
Mini CSS уже содержит стили sorting/filtering/resizing, не импортируйте их повторно. Status использует базовый CSS.
При добавлении Excel:

```tsx
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { createExcelModule } from '@izoklinal/painlessgrid/excel';
import '@izoklinal/painlessgrid/excel.css';

const modules = [...MiniModules, createExcelModule('users.xlsx')];
```

## Собственный модуль

```tsx
import type { GridModule } from '@izoklinal/painlessgrid/base';

type User = { id: number; login: string };
const ActiveRowsModule: GridModule<User> = {
    id: 'app.active-rows',
    requires: ['status'],
    renderStatus: ({ rows }) => <span>Записей: {rows.length}</span>,
};
// modules={[...MiniModules, ActiveRowsModule]}
```

Контракт GridModule<T, P>:
- id уникален в пределах экземпляра грида; requires перечисляет явно подключённые зависимости (ошибка при отсутствии, повторе или цикле). Для requiresAny, optional, conflicts, requiresUI/headless и проверки resolveModules см. [зависимости](modular-dependencies.md).
- filterRows, sortRows — чистые преобразования массива в этом порядке, независимо от порядка перечисления модулей. Внутри каждой фазы соблюдается порядок зависимостей.
- decorateColumns — чистая композиция колонок, после фильтрации/сортировки. Декораторы должны сохранять чужие props и содержимое, если это возможно. Если модулю требуется вычисляемая колонка для фильтрации, текущего контракта недостаточно.
- renderToolbar/renderStatus — возвращают ReactNode. Для hooks возвращайте отдельный компонент JSX, не вызывайте hooks прямо в callback.
- showFilters — запрашивает второй ряд заголовков.
- В ModuleContext доступны rows (текущая выборка), sourceRows (исходные строки), columns, getRowId и индивидуальная ячейка состояния модуля: getState(fallback), updateState(fallback, updater). Обновлять состояние только из обработчиков событий; состояние не должно мутироваться. При удалении/возврате модуля с тем же id в одном mounted Grid его состояние сохраняется. Между экземплярами оно не разделяется.

Модули не должны зависеть от глобальной регистрации или импортировать весь пакет. Держите массив modules, columns, rows, getRowId стабильными, где возможно.

## Модули взаимодействия

`/row-selection`, `/range-selection`, `/keyboard`, `/clipboard` — независимые расширения. См. [руководство](modular-selection.md) для API, сочетаний клавиш, управляемого выбора строк и контракта InteractionContext. Mini не изменился.

## Управление колонками

`/column-layout` и `/column-layout.css` — отдельный модуль порядка, закрепления, скрытия, drag preview и сохранения ширины/макета. Подробнее: [API](modular-column-layout.md).

## Настройки и контекстное меню

Независимые /context-menu и /settings собирают команды и вкладки установленных модулей. [Руководство](modular-surfaces.md).

## Расширенная фильтрация

Независимый /advanced-filtering заменяет простые фильтры Mini при совместной установке. [Руководство](modular-advanced-filtering.md).

## Оформление

Независимый /formatting предоставляет числовые форматы, цвета и правила, не изменяя raw values. [Руководство](modular-formatting.md).

## Ограничения

- Grid/Mini ориентирован на клиентские данные; итоги и группировка доступны через AnalyticsModule. HAVING, персистентные пресеты, графики, worker/server модели остаются в DataGrid/PagedDataGrid. Не переводите существующие аналитические таблицы автоматически.
- Состояние новых модулей пока локально на время монтирования; макет колонок, расширенная фильтрация и оформление сериализуемы и поддерживают управляемое состояние, как и выбор строк, нет совместимости с GridState или API импорта пресетов. Контракт модулей экспериментальный в серии 0.x.
- Установка одного npm-пакета содержит исходно собранные файлы всех модулей. Экономия относится к импортируемому клиентскому коду и CSS, не к размеру npm tarball. В сборке Vite/esbuild/Rollup используйте ESM subpaths. Использование полного DataGrid на том же маршруте может загрузить его код независимо от Mini.
- React остаётся peer dependency. Независимые от React функции фильтрации, сортировки и сравнения общие с прежним headless core.

## Проверка размера

npm run verify пакует и устанавливает библиотеку в изолированного потребителя, затем собирает base, sorting, mini, mini+excel, mini+interaction, mini+layout, layout-only, row-only, menu-only, settings-only, mini+surfaces, advanced-only, mini+advanced, formatting-only, mini+formatting, full с esbuild minify и измеряет gzip без React/ReactDOM.
Проверяются лимиты base 8500 байт JS gzip, mini и sorting 12000, mini+excel, layout-only, menu-only и settings-only 14000, mini+interaction, mini+layout и mini+surfaces 18000 и row-only 12000; advanced-only 16000, mini+advanced 20000; formatting-only 15000, mini+formatting 18000; CSS не более 4096. Также тест проверяет отсутствие Excel и аналитической UI в Mini и отсутствующих базовых модулей в Base/Sorting.

Локальные измерения после добавления оформления (не скачивание npm-пакета):

| Вариант | JS gzip, байт | CSS gzip, байт |
|---|---:|---:|
| Base | 7458 | 1836 |
| Sorting | 8949 | 1983 |
| Mini | 11134 | 2106 |
| Mini + Excel | 13110 | 2141 |
| Mini + взаимодействия | 15788 | 2271 |
| Base + выбор строк | 8540 | 1931 |
| Base + управление колонками | 12190 | 2544 |
| Mini + управление колонками | 15670 | 2770 |
| Base + контекстное меню | 9766 | 2191 |
| Base + настройки | 9510 | 2603 |
| Mini + меню и настройки | 15188 | 3104 |
| Base + расширенная фильтрация | 14072 | 2760 |
| Mini + расширенная фильтрация | 17174 | 2981 |
| Base + оформление | 11819 | 2191 |
| Mini + оформление | 14883 | 2436 |
| Full DataGrid | 55920 | 6482 |

Точные размеры зависят от сборщика, версии, импортов приложения и настроек minify.

Демо: npm run demo → ссылка «Модульный грид» или /?mini. Есть два независимых экземпляра и переключатели Mini/Excel и четырёх модулей взаимодействия и управления колонками, меню, настроек и расширенных фильтров, данные 0/10/1000/100000 строк и широкий набор колонок.

### Аналитическое представление строк

Отдельный entrypoint `/analytics` (см. [итоги и группировка](modular-analytics.md)).
Модуль может предоставить виртуальную геометрию строк и значения итогов через
`buildRowPresentation`. В одном Grid допустим один владелец представления.
Исходные строки остаются доступны фильтрам, Excel и выбору записей.
Выбор ячеек использует отдельную проекцию видимых строк; итог не выдаётся за T.

### Редактирование

Отдельный /editing и /editing.css: редактируемые колонки с чистыми setters,
валидация, атомарные вставка и заполнение, undo/redo. [API](modular-editing.md).

### Вычисляемые колонки

Отдельный /formulas и /formulas.css. FormulaModule и useFormulaModule поддерживают
личные/общие вычисляемые колонки, формулы итогов и динамические схемы.
[Документация](modular-formulas.md).

### Сводная таблица

Отдельный /pivot и /pivot.css: PivotModule, createPivotModule, сохранение
конфигурации, сортировка результатов, вычисляемые колонки, независимые итоги
и экспорт XLSX. Требуется SettingsHostModule или SettingsModule.
[Документация](modular-pivot.md).

### Графики

Отдельный /charts и /charts.css: ChartModule, createChartModule, графики
по текущей выборке, диапазону, итогам групп и снимку сводной.
Требуется SettingsHostModule или SettingsModule. [Документация](modular-charts.md).

### Пресеты

Отдельный /presets и /presets.css: PresetModule, createPresetModule,
выбор разделов, каталог, JSON, конфигурация по умолчанию, управляемый
каталог и программный API. [Документация](modular-presets.md).

## Макет строк

Независимый `/row-layout` — закрепление, индивидуальная высота, детали и
сохранение в пресетах. См. [руководство](modular-row-layout.md).

### Серверная пагинация

`createDataSourceModule({source})` из отдельного entrypoint `/data-source` заменяет локальный запрос, оставляя прежние UI-модули сортировки/фильтрации. См. [контракт](modular-data-source.md).

### Web Worker

`useWorkerModule` из `/worker` — альтернативный DataSource для локальных
снимков. Сортировка и фильтры выполняются в выделенном потоке; UI и
пагинация неизменны. См. [руководство](modular-worker.md).

### Иерархические данные
`createTreeDataModule({getParentId})` из /tree-data, отдельный /tree-data.css.
Фильтры с предками, сортировка соседних узлов и независимое раскрытие.
[Руководство](modular-tree-data.md).
