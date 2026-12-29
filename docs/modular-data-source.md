# DataSourceModule

Используется для таблиц, у которых нельзя загружать весь набор в браузер. Не требует SettingsModule или StatusModule: собственная панель пагинации всегда доступна. Старые DataGrid/PagedDataGrid не меняются.

```tsx
import { Grid, type GridColumn } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { createDataSourceModule, type DataSource } from '@izoklinal/painlessgrid/data-source';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/data-source.css';

type Row = { id: number; price: number };
const columns: GridColumn<Row>[] = [
    { id: 'id', header: 'ID', width: 100, getValue: row => row.id },
    { id: 'price', header: 'Цена', width: 100, getValue: row => row.price },
];
const source: DataSource<Row> = async (query, signal) => {
    const response = await fetch('/api/products/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(query),
        signal,
    });
    if (!response.ok) throw new Error('Ошибка загрузки: ' + response.status);
    return response.json();
};
const modules = [...MiniModules, createDataSourceModule({ source, pageSize: 100 })];

export function Products() {
    return <Grid rows={[]} columns={columns} getRowId={row => row.id} modules={modules}/>;
}
```

## Протокол

- Запрос: `offset` (0-based), `limit`, `sort` (приоритетный массив `{columnId,direction}`), `quickFilters` (массив `{columnId,value}`, AND между колонками), `advancedFilters` (null или версия 1 из AdvancedFilteringModule, включая глобальный search, условия AND/OR и selectedKeys). При установленном AdvancedFilteringModule quickFilters пуст. Скрытые колонки не обнуляют запросы.
- Ответ: `{ rows, total }`, где total — количество всех строк ПОСЛЕ глобальной фильтрации, а rows — точный срез сортированного результата. Сервер должен возвращать последовательные страницы, уникальные стабильные ID, добавить стабильный tie-breaker по ID, валидировать поля и лимиты; не конкатенировать пользовательские значения в SQL.
- Сервер должен обеспечить согласованность total и page, а также реализовать семантику фильтров (в том числе типизированные условия, пустые значения и формат selectedKeys из engine/filtering). При необходимости можно использовать headless функции фильтрации на JS-сервере.
- Опции: source, pageSize (начальное значение, по умолчанию 100), pageSizes ([50,100,250,500] по умолчанию), debounceMs (150), revision (строка/число для обновления набора и сброса на первую страницу). Стабилизируйте source через useCallback или вне компонента; новая ссылка перезапрашивает текущую страницу.
- При изменении запроса/размера страницы начинается загрузка с первой страницы. Старый запрос отменяется, старый результат не отображается. При уменьшении total запрашивается последняя доступная страница. «Обновить» повторяет запрос; «Повторить» после ошибки.
- Сортировка и фильтрация выполняются исключительно источником, не выполняются клиентские filterRows/sortRows. advanced initial/controlled/storage state передаётся как эффективный запрос. Пресеты сортировки и фильтров продолжают работать, номер страницы не сохраняется.
- Группы, HAVING по группам, итоги, сводная, графики, копирование и Excel ограничены текущей страницей. Фасеты также только по загруженной странице; условия и выбор ключей отправляются глобально. Серверные агрегаты, фасеты, экспорт всего набора, редактирование и вычисляемые формулы пока не реализованы. EditingModule и FormulaModule явно несовместимы с DataSourceModule, чтобы не имитировать серверные операции.
- Это постраничная модель, не бесконечная загрузка; хранится один результат, DOM виртуализируется по обеим осям. Worker и кэш блоков — отдельные этапы.

Чистые типы и функции построения/валидации запроса доступны также через `@izoklinal/painlessgrid/core` без React.
