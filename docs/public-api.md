# Публичный API

## Entrypoints

- @izoklinal/painlessgrid — React-компоненты и общие функции.
- @izoklinal/painlessgrid/core — headless TypeScript core для Node/Worker, без React.
- @izoklinal/painlessgrid/style.css — стили, импортируются приложением один раз.

DataGrid — основной компонент. PainlessGrid — его идентичный именованный alias. PagedDataGrid — адаптация постраничного источника. VirtualTable — низкоуровневая виртуализация; имя сохранено, поскольку обозначает самостоятельный компонент, а не пакет.

    import { PainlessGrid, type GridColumn } from '@izoklinal/painlessgrid';
    import '@izoklinal/painlessgrid/style.css';

    type Row = { id: string; profit: number };
    const columns: GridColumn<Row>[] = [
      { id: 'id', header: 'ID', width: 120, getValue: r => r.id, aggregate: false,
        renderCell: ({ row }) => row.id },
      { id: 'profit', header: 'Прибыль', width: 140, getValue: r => r.profit,
        renderCell: ({ row }) => row.profit }
    ];
    export const Example = ({ rows }: { rows: Row[] }) =>
      <PainlessGrid rows={rows} columns={columns} getRowId={r => r.id} storageKey="example.grid.v1" />;

### Контракты

- GridColumn, DataGridProps, DataGridHandle, GridState, GridSummaryRow, GridSummaryContext: см. src/gridTypes.ts, src/gridModel.ts.
- Формулы: FormulaDefinition, FormulaSchema, compileFormulas, readFormulaSchema, useFormulaSchema; totalExpression для итогов.
- Данные/Worker: PageSource, PageRequest, PageResult, localPageReader, workerSource.
- Чистые операции: buildGridView, columnTotals, filterGroupedRoots, groupedLayout, buildPivot и функции состояния.
- Разметка/virtualization: VirtualTableProps, VirtualTableHandle, VirtualColumn.

Типы из dist являются исходной спецификацией. Подробные примеры функций и настроек — в README.

В этой серии 0.x могут быть явно описанные несовместимые изменения. Не импортировать private-файлы dist, не полагаться на внутреннюю DOM-разметку для прикладной логики. Существующие CSS-классы и формат пресетов пока сохраняются.

## Модульный API (экспериментальный)

Новая точка входа `@izoklinal/painlessgrid/base` экспортирует Grid; `/presets/mini` — готовый набор независимых модулей. Описание типов, CSS entrypoints, сторонних модулей и ограничений: [Модульный Grid](modular-grid.md). Старые entrypoints сохранены.

Дополнительные entrypoints `/row-selection`, `/range-selection`, `/keyboard`, `/clipboard` и соответствующий CSS: [модули взаимодействия](modular-selection.md).

`/column-layout`, `/column-layout.css` — [макет колонок, управляемое состояние, сохранение](modular-column-layout.md).

`/context-menu`, `/settings` и одноимённые CSS entrypoints, GridMenuTarget, ModularMenuItem, GridSettingsTab, GridTableOptions: [модульные меню и настройки](modular-surfaces.md).

`/advanced-filtering`, `/advanced-filtering.css` — AdvancedFilteringModule,
createAdvancedFilteringModule, AdvancedFilterState, readAdvancedFilters,
filterAdvancedRows, getAdvancedFacets. [Руководство](modular-advanced-filtering.md).

`/row-layout`, `/row-layout.css` — RowLayoutModule, createRowLayoutModule,
RowLayoutState, readRowLayoutState, RowPinSide. [API и семантика деталей](modular-row-layout.md).

`/data-source`, `/data-source.css` — createDataSourceModule, DataSourceOptions,
DataSource, DataSourceRequest, DataSourcePage. [Контракт серверного источника](modular-data-source.md).
Чистые функции buildDataSourceQuery и validateDataSourcePage также доступны из /core.

`/worker`, `/worker.css` — useWorkerModule, WorkerModuleOptions,
`/worker-client` — createWorkerDataSource и сериализуемые WorkerColumn,
ModularWorkerRequest/Response; `/worker-runtime` — installWorkerRuntime,
createWorkerMessageHandler. Runtime/transport не зависят от React.
[Контракт Web Worker](modular-worker.md).

### TreeData
- /tree-data: createTreeDataModule, TreeDataOptions, TreeDataState, readTreeState.
- /tree-data.css: стили.
- /core: алгоритмы индексирования и layout дерева.
См. [modular-tree-data.md](modular-tree-data.md).
