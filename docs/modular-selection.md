# Модули взаимодействия

Grid из `/base` остаётся единственным компонентом. Mini по-прежнему включает только sorting, filtering, resizing и status. Подключайте дополнительные функции независимо:

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { RowSelectionModule } from '@izoklinal/painlessgrid/row-selection';
import { RangeSelectionModule } from '@izoklinal/painlessgrid/range-selection';
import { KeyboardModule } from '@izoklinal/painlessgrid/keyboard';
import { ClipboardModule } from '@izoklinal/painlessgrid/clipboard';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/row-selection.css';
import '@izoklinal/painlessgrid/range-selection.css';
import '@izoklinal/painlessgrid/keyboard.css';
import '@izoklinal/painlessgrid/clipboard.css';

const modules = [...MiniModules, RowSelectionModule, RangeSelectionModule,
    KeyboardModule, ClipboardModule];
// <Grid rows={rows} columns={columns} getRowId={getRowId} modules={modules} />
```

## Строки

`RowSelectionModule` добавляет закреплённую слева колонку чекбоксов, Shift для диапазона строк, выбор всех отфильтрованных строк (не только viewport), счётчик и сброс. Служебная колонка `__pg_row_selection__` зарезервирована и не входит в экспорт или диапазон данных. Выбор сохраняется по RowId при сортировке и фильтрации; скрытые выбранные строки учитываются в счётчике. Состояние не очищается при исчезновении ID из набора: используйте кнопку сброса или управляйте им самостоятельно. Клик по обычной ячейке не меняет чекбокс.

```tsx
import { useMemo, useState } from 'react';
import { createRowSelectionModule } from '@izoklinal/painlessgrid/row-selection';
import type { RowId } from '@izoklinal/painlessgrid/base';

const [selectedIds, setSelectedIds] = useState<ReadonlySet<RowId>>(() => new Set());
const modules = useMemo(() => [...MiniModules, createRowSelectionModule({
    selectedIds, onSelectedIdsChange: setSelectedIds,
})], [selectedIds]);
// При пакетном действии: selectedIds; setSelectedIds(new Set()) — сброс.
```

Можно задать `defaultSelectedIds` для неконтролируемого режима или `multiple: false` для выбора одной строки. Передавайте новый Set при изменениях, не мутируйте прежний.

## Ячейки и диапазон

`RangeSelectionModule`: клик, Shift+клик, перетаскивание мышью, автоматическая прокрутка по обеим осям у края viewport. Диапазон хранит ID двух конечных ячеек; после сортировки выделяется новый прямоугольник между ними. Если один конец скрыт фильтром или колонка скрыта, диапазон временно не отображается. При возвращении конца он может появиться снова. Служебные колонки исключены.

Статус: количество ячеек, непустых значений, сумма, среднее, минимум, максимум (для конечных чисел). Во время жеста показывается размер диапазона; числовая статистика вычисляется после отпускания. Есть действия выделения всей строки/столбца и сброса. Для очень больших диапазонов расчёт статистики и формирование TSV линейны относительно числа выделенных ячеек. Touch drag пока не реализован.

## Клавиатура

`KeyboardModule` сам по себе даёт одну активную ячейку. С `RangeSelectionModule` также поддерживает расширение диапазона.

| Клавиши | Действие |
|---|---|
| Стрелки | Следующая ячейка |
| Home / End | Начало / конец строки |
| PageUp / PageDown | Примерно высота viewport |
| Ctrl/⌘ + Home / End | Начало / конец таблицы |
| Ctrl/⌘ + стрелки | Границы таблицы |
| Shift + навигация | Расширить диапазон |
| Ctrl/⌘ + A | Выделить все ячейки |
| Shift + Space | Выделить всю строку |
| Ctrl/⌘ + Space | Выделить весь столбец |
| Escape | Снять выделение ячеек |

Навигация автоматически прокручивает виртуализированные строки/колонки. Для полей ввода, ссылок, кнопок и `[data-pg-interactive]` сохраняется штатное поведение. Tab не перехватывается. Выбор строк и ячеек независим.

## Буфер обмена

`ClipboardModule` работает отдельно (одна ячейка) или с диапазоном. Ctrl/⌘+C либо кнопки «Копировать» и «Копировать с заголовками». TSV сохраняет структуру диапазона при вставке в Excel. Используются исходные значения `getClipboardValue`/`getValue`, а не DOM; экранируются разделители и строки, начинающиеся с формулы. Фабрика `createClipboardModule({ includeHeaders: true })` включает заголовки при обычном копировании. Запись через Clipboard API с fallback на обычное копирование, об ошибке сообщает статус. Вставка/редактирование пока не входят в этот модуль.

## Производительность и контракт

Состояние взаимодействия отделено от query pipeline: выделение не перезапускает фильтрацию и сортировку. Карта RowId строится на изменение логической выборки, а не при движении мыши. Выделение не заставляет рендерить строки и колонки за пределами viewport. Модули не зависят друг от друга; при совместном подключении обработчик клика устанавливает ровно один из них.

`InteractionContext` предоставляет карту `rowIndex`, `hasModule`, `getTable`, `getInteractionState` и `updateInteractionState`. Используйте ключи с префиксом вашего модуля; ключи `pg.*` зарезервированы. `decorateInteractionColumns` — финальная UI-фаза, не меняет логические колонки. `rowProps` добавляет атрибуты строки (className и style объединяются, остальные конфликтующие свойства перекрываются). `focusable`, `onKeyDown`, `onCopy`, `renderInteraction`, `renderInteractionStatus` подключают соответствующие точки расширения. События пользователя выполняются первыми, затем модули в порядке зависимостей до `defaultPrevented`. Hooks размещайте в возвращаемых React-компонентах, а не в callback модуля.

Пока речь о плоских клиентских данных Grid. Полный DataGrid сохраняет старые возможности. Движок прямоугольного выделения, TSV и статистики общий, доступен через `/core`. Состояние диапазона локальное; сериализация, управляемое выделение ячеек, группировки, итоги, серверная модель, редактирование и undo/redo в модульной ветке ожидают отдельных этапов.
