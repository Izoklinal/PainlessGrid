# Модуль оформления

Подключайте только при необходимости. Оформление не входит в Mini и не меняет
табличную модель, порядок колонок, фильтры, сортировки или экспорт.

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { SettingsModule } from '@izoklinal/painlessgrid/settings';
import { ContextMenuModule } from '@izoklinal/painlessgrid/context-menu';
import { createFormattingModule } from '@izoklinal/painlessgrid/formatting';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/settings.css';
import '@izoklinal/painlessgrid/context-menu.css';
import '@izoklinal/painlessgrid/formatting.css';

const modules = [...MiniModules, SettingsModule, ContextMenuModule,
    createFormattingModule({
        storageKey: 'report.formatting.v1',
        initialState: {version:1,columns:[
            {columnId:'profit',format:'rubles',decimals:0,rules:[
                {kind:'zero',target:'text',color:'#16a34a',lowColor:'#dc2626',operator:'gt',value:'0'}
            ]}
        ]}
    })];
// <Grid rows={rows} columns={columns} getRowId={getId} modules={modules} />
```

## Возможности

- Настройки → «Оформление»: поиск по названию/категории, цвет фона и текста
  заголовка и ячеек, форматы числа/рублей/процентов/даты, 0–8 знаков после запятой.
  10 в формате процентов означает 10 %, а не 1000 %. Формат даты использует
  локальную дату, как в полном DataGrid.
- Правила: сравнение с константой/другой колонкой, минимум–максимум,
  положительный/отрицательный цвет относительно нуля, полосы данных,
  лучшие/худшие N (включая равные порогу значения). Несколько правил:
  последнее совпавшее правило на конкретную цель перекрывает предыдущие;
  полосы могут сочетаться с текстом и фоном.
- Градиенты, полосы и ранги используют finite numeric raw values текущей
  отфильтрованной клиентской выборки, а не только видимые строки.
  Ноль и null не смешиваются. При min=max градиент не рисуется.
- Изменения применяются сразу и сохраняются при наличии storageKey.
  Сброс колонки и сброс всех правил доступны также в контекстном меню.
- Выделение диапазона поверх условного фона сохраняет цвет выделения.
  Программные props, события ячеек и другие модули продолжают работать.
  Если пользователь явно задаёт числовой формат, он заменяет renderCell
  этой колонки, как в старом DataGrid; при «Исходном виде» кастомный
  renderCell остаётся нетронут. Копирование и Excel используют raw accessors,
  не переносят видимое форматирование в файл.
- SettingsModule или SettingsHostModule обязательны для интерактивного редактора; ContextMenuModule даёт только сброс. Для первоначальных/controlled настроек без хоста используйте headless:true.

## API

FormattingModule — неперсистентный экземпляр по умолчанию.
createFormattingModule({initialState,state,onChange,storageKey,onStorageError,headless})
следует контракту AdvancedFilteringModule. В controlled режиме пересоздавайте
объект модуля при изменении state, storageKey игнорируется. Используйте
стабильный объект модуля при работе с локальным состоянием. Уникальный ключ
для каждой таблицы; конфигурация версии 1 содержит массив columns
(ColumnFormatting), идентифицированный columnId. Неизвестные/удалённые
колонки не влияют на вывод. readFormattingState строго валидирует JSON;
цвета только #RRGGBB; недопустимое сохранённое состояние игнорируется,
явно переданное невалидное состояние отклоняется. Полный GridState
прежнего DataGrid не изменён; единый пресет модулей пока не реализован.

## Производительность

Используется прежний compilePaint; статистика каждой настроенной видимой
колонки компилируется в фазе decorateColumns после фильтрации и сортировки,
а не для каждой ячейки. Прокрутка/выделение не пересчитывают диапазоны.
У top/bottom сортировка O(n log n), прочие числовые правила O(n).
Применение нескольких правил имеет стоимость на отображаемую ячейку.
Фильтры и экспорт сохраняют исходные значения.
