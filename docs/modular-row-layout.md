# RowLayoutModule (0.6, этап 1)

Независимый модуль макета строк, не входит в Mini. Подключает уже существующую
виртуализацию строк, сводные/групповые итоги не заменяет. Требуется
SettingsHostModule/SettingsModule или ContextMenuModule. Для программного
использования разрешён `headless:true`.

```tsx
import { Grid, type GridColumn } from '@izoklinal/painlessgrid/base';
import { createRowLayoutModule } from '@izoklinal/painlessgrid/row-layout';
import { ContextMenuModule } from '@izoklinal/painlessgrid/context-menu';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/row-layout.css';
import '@izoklinal/painlessgrid/context-menu.css';

type Row = {id:number; title:string; children?:Row[]};
const columns: GridColumn<Row>[] = [
  {id:'title',header:'Название',width:200,getValue:r=>r.title}
];
const getId=(r:Row)=>r.id;
const modules=[ContextMenuModule,createRowLayoutModule<Row>({
  getChildren:r=>r.children,
  storageKey:'example.rows.v1',
  initialState:{pins:[{id:1,side:'top'}],heights:[{id:2,height:64}]}
})];
export function Example({rows}:{rows:Row[]}) {
  return <Grid rows={rows} columns={columns} getRowId={getId} modules={modules}/>;
}
```

- Закрепление сверху/снизу независимо от фильтрации и сортировки. Закреплённая
  строка не удваивается. Если закреплённые области не помещаются, они
  возвращаются в обычный виртуализированный поток, сохраняя порядок.
- Высота 24–480 px, индивидуальное число в настройках, увеличение/уменьшение
  через ПКМ, подбор по смонтированной разметке видимых колонок. Для custom
  renderers или точного расчёта по всем колонкам задайте
  `getAutoRowHeight(row, columns)`. Автоподбор — одноразовое действие,
  не ResizeObserver на каждой строке. Полная автоматическая динамическая
  высота по скрытым/невидимым колонкам не гарантируется.
- `getChildren` опционален. При его наличии появляется отдельная первая
  колонка раскрытия. Состояние раскрытия, пины и высоты сохраняются по
  типизированным ID (число 1 не равно строке "1"). Все ID должны быть уникальны
  в дереве. Родитель и потомок могут закрепляться по отдельности.
- Контекстное меню «Строка» и вкладка настроек «Строки», массовые действия.
  Список настроек ограничен первыми 100 отображаемыми строками и ранее
  настроенными ID; остальные доступны из контекстного меню.
- Управляемое состояние `state` + `onChange`, либо `initialState` и
  `storageKey`; версия схемы 1, независимый раздел PresetModule.
- Индивидуальные настройки хранятся и для временно отфильтрованных строк.
  Группировка по колонкам сохраняет свои заголовки и итоги.

## Модель вложенных строк

Дочерние строки — детали, а не самостоятельные наблюдения. Глобальные
фильтры/сортировка, группировка, общие итоги, сводная, обычный Excel и
выбор всех отфильтрованных строк работают по корневым данным, как раньше.
Видимые детали участвуют в выборе диапазона, копировании и графиках
по выделению; детали доступны только для чтения в EditingModule. Для
полноценной иерархической фильтрации и редактирования будет отдельный TreeDataModule.

## Расширение

`enhanceRowPresentation` выполняется после единственного
`buildRowPresentation` (обычно Analytics), до UI. Геометрия и выбор
используют один и тот же порядок закрепления. В простом Grid без модуля
нет кода настроек строк. Сборка не меняет legacy DataGrid.
