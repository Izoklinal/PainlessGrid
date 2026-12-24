# FormulaModule

Вычисляемые колонки в модульном Grid используют тот же безопасный вычислитель,
что и DataGrid. Формулы не выполняют произвольный JavaScript.

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { createFormulaModule } from '@izoklinal/painlessgrid/formulas';
import { SettingsHostModule } from '@izoklinal/painlessgrid/settings';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/formulas.css';
import '@izoklinal/painlessgrid/settings.css';

const formulas = createFormulaModule({
    storageKey: 'products.formulas.v1',
    initialState: { version: 1, columns: [{
        id: 'net', label: 'Прибыль', category: 'Расчёты',
        expression: '[price] - [cost]',
        totalExpression: 'SUM([price]) - SUM([cost])',
        format: 'rubles', decimals: 2,
    }] },
});

<Grid rows={rows} columns={columns} getRowId={row => row.id}
    modules={[...MiniModules, SettingsHostModule, formulas]} />
```

- SettingsHostModule (или полный SettingsModule) обязателен для UI.
  Контекстное меню само не предоставляет редактор. Для программного использования
  установите headless:true. Обычный FormulaModule — пустой локальный редактор.
- ID колонки уникален, не может совпадать с исходным или начинаться с __pg_.
  Созданные через UI ID стабильны при переименовании и не переиспользуются при
  удалении. Ссылки в выражениях указывают на ID, а не название.
- Формат FormulaDefinition общий с Full DataGrid: label, expression, valueType,
  totalExpression, category, width, format, decimals, aggregate, weightColumnId,
  sortable, filterable. Список функций: ROW_FUNCTIONS/TOTAL_FUNCTIONS движка.
- Синтаксическая подсветка, автодополнение (Ctrl+Space, стрелки, Enter),
  проверка ссылок, циклов, ограничений на выражения, предпросмотр первых пяти
  значений и итога по текущей отфильтрованной выборке.
- FormulaModule создаёт raw getValue и getTotal. Mini, расширенные фильтры,
  группировка, форматирование, выбор/копирование и Excel используют те же
  вычисленные значения. Общий/групповой итог отображает AnalyticsModule;
  агрегатные формулы вычисляются по наблюдениям. Без totalExpression используется
  стандартная агрегация, если она не отключена. Явное переопределение агрегации
  в Analytics имеет приоритет.
- Формулы только для чтения в EditingModule. После изменения исходных значений
  пересчитываются все зависимые колонки. Не мутируйте входные строки/колонки.
- При удалении личной формулы, на которую ссылается другая, UI блокирует удаление.
  Остальные модули игнорируют настройки отсутствующих колонок; их сохранённые
  записи не удаляются автоматически, что позволяет вернуть общую колонку с тем же ID.
- Состояние личных формул version:1/columns сохраняется через storageKey,
  или передаётся управляемым через state/onChange. Не используйте один ключ
  для разных таблиц. initialState используется при отсутствии сохранения.

## Общие динамические колонки из БД

Передайте статические managedFormulas или используйте хук:

```tsx
import { useFormulaModule } from '@izoklinal/painlessgrid/formulas';

const source = useCallback(async (signal: AbortSignal) => {
    const response = await fetch('/api/report/formulas', { signal });
    if (!response.ok) throw new Error('Не удалось загрузить схему');
    return response.json();
}, []);

const formulas = useFormulaModule({
    storageKey: 'report.personal.formulas.v1',
    schemaKey: 'report',
    schemaSource: source,
});
```

Ожидается ответ:

```json
{
  "version": 1,
  "columns": [
    {
      "id": "shared:margin",
      "label": "Маржа, %",
      "expression": "[profit]/[turnover]*100",
      "totalExpression": "SUM([profit])/SUM([turnover])*100",
      "valueType": "number",
      "format": "percent"
    }
  ]
}
```

Общие определения владеют своими ID и не редактируются в личном редакторе.
Личные колонки могут ссылаться на общие, но не наоборот. Общие определения
не записываются в localStorage. Повторный запрос (кнопка «Обновить схему» в
настройках) сохраняет последнюю структурно корректную схему при ошибке сети
или формата; валидная новая схема заменяет её. Неверные выражения, неизвестные
ссылки и конфликты ID новой схемы показываются в списке формул; некорректная
строковая формула не добавляется, некорректная формула итога даёт null.
При смене schemaKey или source старые ответы отменяются; старые общие
определения не переносятся. При смене аккаунта/таблицы также задайте отдельный
storageKey и React key экземпляра Grid для сброса личного состояния.

Кнопка «Скачать схему формул» формирует JSON для публикации на сервере.
Серверное хранение, права публикации, HTTP API и миграции БД остаются задачей
приложения; библиотека не пишет в сервер напрямую.

## Фаза deriveColumns

Grid выполняет transformRows → deriveColumns → filterRows → sortRows →
layoutColumns → decorateColumns → buildRowPresentation. inputColumns —
исходные определения, sourceColumns включает вычисляемые колонки до
применения layout. Ни одна формула не требует React внутри вычислителя.
