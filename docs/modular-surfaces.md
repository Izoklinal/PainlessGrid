# Модульные меню и настройки

Два независимых entrypoint, не меняющих MiniModules и полный DataGrid.

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { ContextMenuModule } from '@izoklinal/painlessgrid/context-menu';
import { createSettingsModule } from '@izoklinal/painlessgrid/settings';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/context-menu.css';
import '@izoklinal/painlessgrid/settings.css';

const modules = [
    ...MiniModules,
    ContextMenuModule,
    createSettingsModule({ storageKey: 'users.table.v1' }),
];
// <Grid rows={rows} columns={columns} getRowId={getId} modules={modules} />
```

- ContextMenuModule: ПКМ по заголовку, ячейке или области таблицы; Shift+F10 / Menu с фокусом на гриде или заголовке. Подменю группируются по group, справа/слева в зависимости от доступного места; узкое окно использует кнопку «Назад». Escape закрывает меню, ArrowUp/Down/Home/End перемещают фокус, ArrowRight/Left открывают/закрывают подменю. На интерактивных элементах сохраняется нативное поведение (включая поля фильтра). При отсутствии команд браузерное меню не блокируется.
- SettingsModule: окно с вкладками, высота строк, нумерация, видимость и закрепление заголовка, групповые заголовки (если у колонок задан group), скрытие полос прокрутки. Нумерация визуальная, после фильтрации и сортировки, не участвует в выборе диапазона и выгрузке. При отключении модуля исходные пропсы восстанавливаются.
- createSettingsModule({storageKey,showButton,onStorageError}): ключ уникален для таблицы, версионированное локальное сохранение только её параметров; без ключа состояние локально. showButton по умолчанию true независимо от других модулей; false скрывает кнопку и требует ContextMenuModule. SettingsHostModule / createSettingsHostModule({showButton}) — минимальный хост только для вкладок других модулей, без собственных параметров таблицы. Выберите его или SettingsModule, не оба (общий ID settings).
- createContextMenuModule({onError}): обработчик ошибки выполнения команды; меню также отображает сообщение.
- Сортировка и фильтрация дают собственные вкладки и команды (пока быстрые текстовые фильтры по вхождению). ColumnLayoutModule даёт вкладку «Колонки», при отсутствии SettingsModule сохраняется прежняя кнопка.
- ExcelModule предоставляет вкладку и команду, убирает дублирующую кнопку панели. RowSelectionModule, RangeSelectionModule и ClipboardModule добавляют команды только при подключении.

## Собственное расширение

```tsx
import type { GridModule } from '@izoklinal/painlessgrid/base';
type Row = { id: number };
const MyModule: GridModule<Row> = {
  id: 'my-app',
  contextMenuItems: (ctx, target) => [
    { id: 'log', group: 'Приложение', label: 'Данные',
      run: () => console.log(target, ctx.rows.length) },
  ],
  settingsTabs: ctx => [
    { id: 'info', label: 'Информация', render: () => <p>Строк: {ctx.rows.length}</p> },
  ],
};
```

Callbacks чистые и вызываются лишь когда соответствующая UI-поверхность запрашивает вклады; React hooks размещать во вложенных компонентах. ID вкладок и команд локальны для модуля, результирующие ID имеют вид module:id; не используйте двоеточие в ID, повторные итоговые ID отклоняются. Порядок соответствует разрешённому порядку модулей. GridMenuTarget — discriminated union table/header/cell/summary, итог определяется summaryId, строка определяется стабильным rowId, а не индексом DOM. Синтетическая колонка может не иметь columnId. run допускает Promise<void>, disabled и checked поддерживаются. Для сохранения нативного меню в кастомном интерактивном элементе задайте data-pg-interactive.

configureTable возвращает частичные параметры VirtualTable без перестроения query; renderInteractionToolbar добавляет элементы панели. Последний модуль, возвращающий один и тот же параметр, имеет приоритет.

Пока нет единой сериализации состояния всех модулей, общих пресетов. Сортировка и простые фильтры не сохраняются автоматически после перезагрузки. Для расширенных фильтров с собственным сохранением см. [AdvancedFilteringModule](modular-advanced-filtering.md). Старый DataGrid не изменён.
