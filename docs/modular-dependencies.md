# Зависимости модульного Grid

Массив modules остаётся единственным источником состава грида. Нет глобального
реестра, автоматических импортов, загрузки модулей по ID и скрытых CSS. Проверка
выполняется при создании/изменении массива (внутри memo), не на каждую строку
или ячейку. MiniModules по-прежнему включает только sorting/filtering/resizing/status.

## Метаданные собственного модуля

```ts
import type { GridModule } from '@izoklinal/painlessgrid/base';

const MyModule: GridModule<{id:number}> = {
  id: 'my-app',
  requires: ['status'],
  requiresAny: ['settings', 'context-menu'],
  optional: ['clipboard'],
  conflicts: ['my-incompatible-module'],
  // ...
};
```

| Поле | Семантика |
| --- | --- |
| id | Уникальный непустой ID в одном Grid |
| requires | Все указанные модули должны быть установлены и обработаны перед этим модулем |
| requiresAny | Хотя бы один установленный модуль должен быть обработан раньше; альтернативы проверяются в указанном порядке, циклический вариант пропускается, если существует допустимый |
| optional | Информация о необязательных интеграциях; используйте ctx.hasModule(id) для их активации; не требует установки и не меняет порядок |
| conflicts | Ни один из указанных модулей не может быть установлен одновременно; достаточно одностороннего объявления |
| requiresUI | Хотя бы один установленный UI-хост; проверяется наличие, не порядок |
| headless | Явно допускает отсутствие requiresUI; не отменяет requires, requiresAny, conflicts или уникальность ID |

Пустые списки не задают условий. Упорядочение стабильно и выполняется для
requires/requiresAny. Ошибка при отсутствии обязательных модулей, дублирующихся
ID, конфликте или неразрешимом цикле прерывает запуск невалидной композиции,
с сообщением PainlessGrid и ID проблемного модуля.
UI-хосты только собирают дескрипторы вкладок/команд, поэтому требуют наличия,
но не порядка выполнения. optional не создаёт циклов даже если модули
ссылаются друг на друга. Все прежние фазы Grid сохраняют свои границы.

При сборке конфигурации из пользовательских настроек можно проверять её заранее:

```ts
import { resolveModules } from '@izoklinal/painlessgrid/base';
try {
  const resolved = resolveModules(modules);
  // Передайте resolved в Grid; передавайте новые массивы при изменении.
} catch (error) {
  // Покажите понятное сообщение в вашем UI. Не запускайте невалидную таблицу.
}
```

resolveModules не мутирует исходный массив и возвращает исходные объекты
модулей в новом массиве. Не изменяйте массив или метаданные на месте.

## Встроенные модули

| Модуль | Требуемый интерфейс | Собственный UI |
| --- | --- | --- |
| AnalyticsModule | settings ИЛИ context-menu | Раскрытие групп, индивидуальные итоги |
| FormattingModule | settings | Редактор находится во вкладке; ПКМ только сбрасывает правила |
| SettingsModule / SettingsHostModule | context-menu, только если showButton:false | Кнопка настроек и окно |
| ContextMenuModule | — | Контекстное меню |
| Sorting / Filtering / Resizing / Status | — | Заголовок, быстрый фильтр, ресайз, статус |
| AdvancedFiltering / ColumnLayout / Excel | — | Собственные доступные элементы, когда внешнего хоста нет |
| RowSelection / RangeSelection / Keyboard / Clipboard | — | Выбор, клавиатура и копирование |

ClipboardModule самостоятельно умеет выбирать одну ячейку и копировать её.
Не следует искусственно требовать RangeSelectionModule или KeyboardModule.
Фильтры Mini и AdvancedFilteringModule совместимы: расширенный модуль
заменяет быстрые фильтры, не является конфликтующим.

Минимальное управление:

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { SettingsHostModule } from '@izoklinal/painlessgrid/settings';
import { AnalyticsModule } from '@izoklinal/painlessgrid/analytics';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/settings.css';
import '@izoklinal/painlessgrid/analytics.css';

const modules = [SettingsHostModule, AnalyticsModule];
// <Grid rows={rows} columns={columns} getRowId={getId} modules={modules} />
```

SettingsHostModule и SettingsModule имеют один ID settings, выбирайте один.
Первый содержит окно и вкладки других модулей, второй добавляет собственные
параметры таблицы (высота строк, нумерация, полосы прокрутки и заголовки).
Оба поддерживают createSettingsHostModule/createSettingsModule с showButton:false,
но тогда в массив обязательно добавьте ContextMenuModule.
Если нужен только ПКМ, подключите ContextMenuModule + AnalyticsModule:
основные действия группировки и итогов доступны в меню; выбор способа
агрегации и порядка уровней требует вкладки настроек или программного state.

## Headless

```ts
import { createAnalyticsModule } from '@izoklinal/painlessgrid/analytics';
import { createFormattingModule } from '@izoklinal/painlessgrid/formatting';

const modules = [
  createAnalyticsModule({headless:true, initialState:{showTotals:true}}),
  createFormattingModule({headless:true, initialState:{version:1,columns:[
    {columnId:'profit',format:'rubles'}
  ]}}),
];
```

headless означает разрешение на отсутствие внешнего интерфейса управления,
а не удаление React, визуального рендера или всех вкладок из сборки.
Если хост подключён, его вкладки/команды работают как раньше.
В controlled-режиме пересоздавайте модуль при изменении state.
Обязательные функциональные зависимости и конфликты проверяются всегда.

При обновлении ранее работавшей композиции без хостов явно укажите
headless:true для программного использования Analytics/Formatting;
иначе добавьте соответствующий UI-хост.
