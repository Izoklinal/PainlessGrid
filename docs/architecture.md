# Архитектура PainlessGrid

Репозиторий независим от wbMonitor. Не переносим сюда расчёт комиссий, карточки WB/Ozon и запросы к БД. Публичный интерфейс описывается TypeScript-типами, бизнес-логика передаётся адаптерами.

## Текущая структура

| Слой | Файлы |
|---|---|
| Headless core, типы и состояние | src/core.ts, src/model.ts, src/gridModel.ts |
| Формулы и схемы | src/engine/formulas.ts, src/engine/formulaSchema.ts |
| Группы, фильтры, агрегации и форматирование | src/engine/groups.ts, src/engine/columns.ts, src/engine/format.ts, src/gridModel.ts |
| Сводная, редактирование, источник страниц | src/engine/pivot.ts, src/engine/edit.ts, src/engine/source.ts |
| Низкоуровневая виртуализация | src/VirtualTable.tsx, src/model.ts, src/types.ts |
| React-композиция и данные | src/DataGrid.tsx, src/useGridData.tsx, src/useGridEditing.tsx |
| Настройки и поля | src/GridSettings.tsx, src/ColumnTools.tsx, src/FormulaEditor.tsx, src/FilterPopover.tsx, src/FacetPicker.tsx |
| Взаимодействия заголовков | src/headerGestures.ts, src/ColumnDragPreview.tsx |
| Графики/экспорт | src/SelectionChart.tsx, src/engine/chart.ts, src/xlsx.ts |
| Пагинация и Worker | src/PagedDataGrid.tsx, src/workerSource.ts |
| Модульный Grid | src/base.ts, src/modular/, src/modules/, src/presets/ |
| Общие примитивы запросов | src/engine/values.ts, src/engine/filtering.ts, src/engine/sorting.ts |
| Выделение, навигация, TSV | src/engine/selection.ts, src/modular/cells.tsx |
| Макет колонок | src/engine/columnLayout.ts, src/modules/column-layout.tsx |
| Внешний API | src/index.ts, src/gridTypes.ts, src/core.ts |
| Тесты | tests/, e2e/, scripts/check-package.mjs |

## Поток данных

    данные + колонки + формулы + GridState
                  |
              compileFormulas
                  |
              buildGridView
          (фильтры и сортировка строк)
                  |
             filterGroupedRoots
            (HAVING по группам)
                  |
        итоговая отфильтрованная выборка
          /           |             \
    groupedLayout    итоги      Excel / сводная
           |
      VirtualTable
    (окно видимых строк и колонок)

В ручном режиме источник данных отвечает за сортировку и фильтры строк глобально. HAVING, группировки и итоги на клиенте применяются к загруженной странице. Не выдавать их за результаты всего серверного набора.

Формулы компилируются из ограниченного языка; формулы итогов считаются по наблюдениям, а не по форматированным итогам. Для пользовательских итогов getSummaryRows/getGroupSummaryRows нужно возвращать raw getValue. При изменении фильтров общая выборка должна быть согласована с экспортом.

Движок не должен зависеть от React; UI не должен дублировать алгоритмы ядра. При изменении интерфейсов сохранять предыдущие вызовы и задокументировать переход. Не переименовываем CSS-классы, формат пресетов или storageKey пользователя ради брендинга.

## ADR

Нетривиальные решения фиксируем отдельным файлом docs/adr/NNNN-title.md: контекст, решение, альтернативы, последствия. Решение о единственном источнике кода — [0001](adr/0001-single-source.md).

Модульная ветка UI описана в [руководстве](modular-grid.md) и [ADR 0002](adr/0002-modular-grid.md). Она использует тот же VirtualTable, но не импортирует полный DataGrid.

Модульный Grid отделяет query state от namespaces взаимодействия, чтобы при выделении не повторять обработку всего набора данных. Подробнее: [ADR 0003](adr/0003-interaction-state.md).

Логическая фаза layoutColumns и временный drag preview описаны в [ADR 0004](adr/0004-modular-column-layout.md).

Дескрипторные меню и вкладки без зависимостей между UI-хостами и функциями: [ADR 0005](adr/0005-modular-surfaces.md), [API](modular-surfaces.md).

Типизированная расширенная фильтрация плоских клиентских данных — [ADR 0006](adr/0006-modular-advanced-filtering.md), [API](modular-advanced-filtering.md).

Условное форматирование модульного грида: [ADR 0007](adr/0007-modular-formatting.md), [API](modular-formatting.md).

Модуль Analytics предоставляет фазу представления после фильтрации, сортировки
и компоновки колонок. Геометрия и агрегаты мемоизированы независимо от выбора
ячеек, меню и прокрутки. Контракт GridPresentation хранит значения итогов отдельно
от исходных объектов; общий движок группировки/агрегации используется также Full DataGrid.

Явные зависимости модулей и минимальный SettingsHostModule: [ADR 0009](adr/0009-module-dependencies.md), [API](modular-dependencies.md).

EditingModule использует общий движок edit и чистый адаптер immutable setters.
Фаза transformRows предшествует фильтрам; сырой пропс доступен как inputRows,
sourceRows после трансформации включает принятые изменения. См. [API](modular-editing.md).

FormulaModule добавляет фазу deriveColumns перед фильтрацией и сортировкой.
inputColumns содержит исходные определения, sourceColumns — эффективные
определения после deriveColumns, до layout. Общие схемы загружаются через
React-хук; чистый движок не зависит от транспорта. [API](modular-formulas.md).

PivotModule — независимая виртуализированная проекция отфильтрованных строк
и эффективных колонок, без подмены основного представления. Состояние сводной
отделено от query pipeline; общий разреженный движок и формулы итогов.
[ADR 0012](adr/0012-modular-pivot.md), [API](modular-pivot.md).

Модульные графики используют чистый движок `engine/modularChart.ts` с ленивой
матрицей; собственный UI не связан с legacy SelectionChart. Связь со сводной
через локальный interaction state, без импорта ChartModule. Подробнее:
[ADR 0013](adr/0013-modular-charts.md).

PresetModule использует опциональные versioned adapters модулей, а не
сериализацию внутренних query/interaction maps. Предварительная валидация
через чистый движок, применение через обычные state setters. Mini содержит
только декларации своих кодеков; каталог и JSON-логика не входят в Base/Mini.
[ADR 0014](adr/0014-modular-presets.md), [API](modular-presets.md).

RowLayoutModule расширяет готовую проекцию Analytics отдельной фазой
enhanceRowPresentation: переиспользует buildRowModel/partitionPinnedRows,
сохраняет синтетические группы и итоги, добавляет детали и переменную геометрию
без изменения корневой выборки. [API](modular-row-layout.md).
Решение зафиксировано в [ADR 0015](adr/0015-modular-row-layout.md).

Модульный удалённый источник описан в [руководстве](modular-data-source.md). Он владеет глобальной фазой фильтрации/сортировки; последующие операции — по странице.

WorkerModule переиспользует DataSourceModule; query pipeline в выделенном
Worker, сериализуемая схема колонок, кэш одной выборки, latest-wins очередь.
[API](modular-worker.md), [ADR 0017](adr/0017-modular-worker.md).

TreeDataModule: плоский индекс parent ID, фазы completeFilteredRows
и orderQueriedRows, раскрытие только в представлении. [API](modular-tree-data.md),
[ADR 0018](adr/0018-modular-tree-data.md).
