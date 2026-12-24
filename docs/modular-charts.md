# ChartModule — конструктор графиков

Один компонент Grid, отдельный entrypoint. Mini/Legacy DataGrid не изменены.

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { SettingsHostModule } from '@izoklinal/painlessgrid/settings';
import { createChartModule } from '@izoklinal/painlessgrid/charts';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/settings.css';
import '@izoklinal/painlessgrid/charts.css';

const charts = createChartModule({
    storageKey: 'sales.charts.v1',
    initialState: { source: 'filtered', type: 'line', valueIds: ['profit', 'turnover'], labelId: 'article' },
    filename: 'sales-chart.svg',
});

<Grid rows={rows} columns={columns} getRowId={row => row.id}
    modules={[...MiniModules, SettingsHostModule, charts]} />
```

- **Обязательная зависимость:** SettingsHostModule или SettingsModule.
  ContextMenuModule необязателен: добавляет подменю «Графики».
  RangeSelectionModule, AnalyticsModule, PivotModule, FormulaModule и
  фильтры подключаются независимо; их результаты автоматически доступны.
- **Источники:** текущие filtered/sorted rows (не только viewport),
  выделенная матрица видимых логических ячеек включая общий итог и итоги
  групп, отдельно включённые итоги групп, снимок сводной. Для сводной
  нажмите «Построить график» в её вкладке. Снимок не включает margins и
  не обновляется сам: повторите действие после изменения сводной.
  Вложенные групповые итоги могут пересекаться — не суммируйте их между собой.
  При серверной пагинации график охватывает только переданные записи.
- **Настройки:** линии, группированные столбцы, точечное отображение;
  серии по строкам или столбцам; X — подпись (категория/порядковая позиция),
  Y — числовые показатели; несколько серий; индивидуальные цвета;
  переключатели видимости, легенда, подсказки, масштаб и позиция.
  Точки пока используют категориальную ось, не XY-регрессию.
- **Состояние:** ChartModule — готовый экземпляр без хранения, createChartModule
  — initialState, state/onChange (controlled), storageKey, onStorageError,
  filename. Сохраняются настройки источника, типа, направления, показателей,
  подписи, легенды, цвета. Масштаб, текущая страница серий, отключённые серии
  и снимок сводной — временные. Уникальный storageKey для каждого грида.
  Неизвестные ID показателей не подменяются другими.
- **Производительность:** расчёт только внутри открытой вкладки; lazy
  ChartMatrix, 12 серий на страницу, максимум 401 отрисованная точка на
  серию. Шаг равномерной выборки указан в панели; увеличьте масштаб для
  деталей. Статистика и границы Y вычисляются по всем числам видимых
  серий в текущем окне, не по сэмплам. Равномерная выборка может пропустить
  короткие пики; приближение показывает каждое значение при малом окне.
  null, undefined, строки и нечисловые значения не превращаются в ноль.
- **Экспорт:** SVG текущего графика, окна, активных серий и легенды, с
  разрешёнными цветами темы. Не XLSX и не полный набор данных.
- **Pure API:** buildMatrixChart(matrix, state, page?, start?, end?, hidden?),
  readChartState(raw), emptyChart, типы ChartState, ChartSource, ChartMatrix.
  Индексы окна включительны, series keys стабильны внутри источника и
  направления. Абстракция не требует React для вычислений.

Демо: npm run demo → /?mini → «Графики». Для проверки интеграций включите
соседние модули. В перспективе: числовая X-ось и даты в реальном масштабе,
расширенная выборка с сохранением экстремумов, PNG, много графиков и dashboard.
