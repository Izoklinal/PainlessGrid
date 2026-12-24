# Итоги и группировка

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { createAnalyticsModule } from '@izoklinal/painlessgrid/analytics';
import { SettingsModule } from '@izoklinal/painlessgrid/settings';
import { ContextMenuModule } from '@izoklinal/painlessgrid/context-menu';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/analytics.css';
import '@izoklinal/painlessgrid/settings.css';
import '@izoklinal/painlessgrid/context-menu.css';

const analytics = createAnalyticsModule({
    storageKey: 'products.analytics.v1',
    initialState: { showTotals: true, groupBy: ['brand'], showGroupTotals: true },
});

// Stable module definitions outside render (or useMemo).
<Grid rows={rows} columns={columns} getRowId={row => row.id}
    modules={[...MiniModules, SettingsModule, ContextMenuModule, analytics]} />
```

- Нужен хотя бы один интерфейс управления: SettingsModule/SettingsHostModule или ContextMenuModule. Для программного использования без них задайте headless:true.
- Без модуля нет движка группировки или аналитических вкладок в Mini.
- Итоги строятся по отфильтрованным исходным строкам, не по DOM; свёртывание групп их не меняет.
- Агрегация задаётся в описании колонки (`aggregate: false` для артикулов и идентификаторов), или переопределяется в настройках. Взвешенная средняя требует колонки веса. Поддерживаются существующие getTotal/custom aggregate.
- Группы и промежуточные итоги имеют независимую видимость. Скрытие родительской группы скрывает вложенные группы, но не её собственный итог.
- Сортировка групп использует агрегат сортируемой колонки; группировочная колонка сортируется по ключу группы.
- При подключении RangeSelectionModule, KeyboardModule, ClipboardModule итоги участвуют в выборе, навигации и TSV. Диапазон включает видимые строки и итоги, но не заголовки групп. При изменении состава видимых строк скрытые концы диапазона перестают разрешаться. При включении/выключении аналитической проекции прежний диапазон сбрасывается визуально.
- Состояние можно хранить через storageKey или передавать управляемым через state/onChange. Не используйте один storageKey для разных таблиц.
- ExcelModule пока экспортирует отфильтрованные исходные строки, без визуальных итогов. HAVING и графики остаются следующими этапами; вычисляемые колонки доступны через FormulaModule. Старый DataGrid не изменяет API.
