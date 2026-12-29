# TreeDataModule (0.6)

TreeData работает с плоским локальным списком узлов и ссылкой на родителя.
В отличие от RowLayout.getChildren, все узлы входят в query pipeline.

```tsx
import { Grid, type GridColumn } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { createTreeDataModule } from '@izoklinal/painlessgrid/tree-data';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/tree-data.css';

type Row = { id: string; parentId: string | null; name: string };
const columns: GridColumn<Row>[] = [
    { id: 'name', header: 'Название', width: 240, getValue: row => row.name },
];
const tree = createTreeDataModule<Row>({
    getParentId: row => row.parentId,
    defaultExpandedDepth: 1,
    storageKey: 'company.tree',
});
const modules = [...MiniModules, tree];
const getId = (row: Row) => row.id;
export function Departments({ rows }: { rows: readonly Row[] }) {
    return <Grid rows={rows} columns={columns} modules={modules} getRowId={getId} />;
}
```

- Родители могут находиться после детей. ID уникальны во всём дереве; число и строка
  с тем же представлением различны. null/undefined — корень. Сирота по умолчанию
  становится корнем, `orphans:'error'` включает строгое поведение.
  Дубли, невалидные ID и циклы отклоняются.
- Используйте неизменяемые снимки rows и стабильную функцию getRowId. Индекс дерева
  переиспользуется для того же снимка; алгоритмы итеративны.
- Фильтры ищут по всем узлам, затем добавляют предков совпадений, но не посторонних
  потомков. Сортировщики получают эту дополненную выборку. После сортировки
  восстанавливается depth-first обход, соседние узлы сортируются по обычным правилам.
- При активной фильтрации, исключившей хотя бы один узел, режим default раскрывает
  пути совпадений; явное сворачивание и режим none имеют приоритет.
  `revealMatches:false` отключает это поведение. `defaultExpandedDepth:0` — закрытое дерево.
- Раскрытие не влияет на отфильтрованный набор, Excel, общую статистику и выбор всех
  строк; диапазон ячеек видит только показанные узлы. Данные в экспорт идут в
  иерархическом порядке без служебной колонки. Добавленные предки — полноценные
  строки выборки, а не скрытые значения; если их поля уже содержат агрегаты,
  автоматическое суммирование всех узлов может удваивать значения.
- Первая отдельная колонка содержит кнопку раскрытия и номер уровня.
  Для глубины выше 7 визуальный отступ ограничен; истинная глубина не ограничена.
- Нижние кнопки работают без UI-хостов; Settings/ContextMenu добавляют те же действия.
  Состояние version:1 (mode, expanded, collapsed) можно хранить в localStorage,
  через PresetModule или контролировать посредством state/onChange.
- RowLayoutModule можно подключать для высот и закрепления (без getChildren).
  Закрепление перемещает отдельный видимый узел, не всю ветвь; сворачивание предка
  скрывает даже закреплённого потомка. TreeData владеет раскрытием.
- AnalyticsModule (синтетическая группировка) и DataSource/Worker (неполный локальный набор)
  пока несовместимы. Нет ленивого запроса детей с сервера и автоматических итогов ветвей.
  Если данные вложенные, преобразуйте их в плоские узлы с parentId до передачи в Grid.
- Headless алгоритмы доступны из /core: buildTreeIndex, includeTreeAncestors,
  orderTreeRows, layoutTree, treeBranchIds, treeExpandedIds.

Демо: http://127.0.0.1:4187/?mini&treeData
