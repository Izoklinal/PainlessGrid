# PivotModule — сводная таблица

Отдельный модуль для Grid, переиспользующий чистый движок `buildPivot` и
VirtualTable. Он создаёт независимую сводную во вкладке «Сводная», не заменяет
основной грид, не меняет его данные и не требует AnalyticsModule или ExcelModule.

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { SettingsHostModule } from '@izoklinal/painlessgrid/settings';
import { createPivotModule } from '@izoklinal/painlessgrid/pivot';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/settings.css';
import '@izoklinal/painlessgrid/pivot.css';

const pivot = createPivotModule({
    storageKey: 'sales.pivot.v1',
    initialState: { row: 'brand', column: 'subject', value: 'profit', aggregate: 'sum' },
    filename: 'sales-pivot.xlsx',
});

<Grid rows={rows} columns={columns} getRowId={row => row.id}
    modules={[...MiniModules, SettingsHostModule, pivot]} />
```

- `PivotModule` — без начальных полей и хранения; фабрика предоставляет
  `initialState`, управляемый `state` / `onChange`, уникальный `storageKey`,
  `filename`, `onStorageError` и `limits`.
- Требуется SettingsHostModule или SettingsModule. Само контекстное меню
  редактор не предоставляет. При желании можно использовать настройки только
  из контекстного меню (`createSettingsHostModule({showButton:false})`).
- Версионированное состояние включает ID измерений и показателя, агрегацию,
  вес, независимое отображение обоих итогов и сортировку строк. После смены
  осей сортировка сбрасывается. Локальное состояние сохранено раздельно от
  исходных данных, макета и формул. Не задавайте один storageKey разным гридам.
- Выбор строк/столбцов, показателя, восьми стандартных агрегаций и режима
  «По правилам колонки». Поменять оси, сортировать по названию, итогу, значению
  любого столбца. Неизвестные/удалённые колонки дают понятную ошибку, а не
  подмену показателя.
- Итоги строк и столбцов можно скрыть независимо. Общие итоги считаются
  по исходным наблюдениям, а не по агрегированным ячейкам. Сортировка и
  скрытие итогов не запускают повторную агрегацию.
- Формулы из FormulaModule доступны как обычные поля; «По правилам колонки»
  использует `getTotal` (включая агрегатную формулу) либо `aggregate` колонки.
  Например `SUM([profit])/SUM([turnover])*100`. Явная агрегация сводной
  переопределяет собственную формулу итога. Для независимого AnalyticsModule
  действуют его собственные override-правила, не переносимые в сводную.
- Данные — `ctx.rows` после редактирования, вычисления колонок, фильтрации и
  сортировки; свёрнутые группы, скрытые колонки и область прокрутки основного
  грида не влияют. Сводная работает с клиентскими наблюдениями, при ручной
  загрузке страницы результат только по загруженному набору.
- Строки и колонки сводной виртуализированы; агрегации в разреженных
  корзинах, без плотной матрицы на этапе вычисления. По умолчанию: максимум
  100 000 групп строк, 512 групп столбцов и 1 000 000 потенциальных ячеек
  (с заголовком и итогами). При превышении показывается ошибка без
  усечения данных. Можно настроить пределы через `limits`.
- XLSX использует всю текущую матрицу в выбранном порядке, с текущим
  отображением итогов, исходными числовыми значениями и пустыми ячейками,
  не текстом из интерфейса. Экспорт сводной независим от ExcelModule.
- На этом этапе одна строковая ось, одна столбцовая ось и один показатель,
  как в прежнем Full DataGrid. Многоуровневые измерения, несколько показателей,
  разбивка дат по периодам и перенос сводной в основное представление
  остаются отдельными расширениями.

## Программное использование

```ts
import { buildModularPivot, emptyPivot, modularPivotValues } from '@izoklinal/painlessgrid/pivot';
const config = { ...emptyPivot, row: 'brand', column: 'subject', value: 'profit' };
const result = buildModularPivot(rows, columns, config);
const values = [...modularPivotValues(result, config)];
```

`readPivotState` нормализует сохранённый JSON версии 1;
`modularPivotHeaders` и `modularPivotValues` формируют одинаковую проекцию
для внешнего экспорта. Чистый движок прежней сводной остаётся доступен из
`/core`; его старый PivotConfig не меняется. UI-адаптер не импортируется в
Base, Mini и прочие модульные сборки.
