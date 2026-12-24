# PresetModule — единая конфигурация Grid

Отдельный entrypoint `/presets` и `/presets.css`. Не путать
с `/presets/mini` (списком мини-модулей).
`PresetModule` — без хранения; фабрика `createPresetModule` позволяет
использовать storageKey, управляемый каталог, API и начальную конфигурацию.

```tsx
import { Grid } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { SettingsModule } from '@izoklinal/painlessgrid/settings';
import { createPresetModule } from '@izoklinal/painlessgrid/presets';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/settings.css';
import '@izoklinal/painlessgrid/presets.css';

const presets = createPresetModule({ storageKey: 'sales.presets.v1' });
<Grid rows={rows} columns={columns} getRowId={row => row.id}
    modules={[...MiniModules, SettingsModule, presets]} />
```

- По умолчанию нужен SettingsHostModule или SettingsModule. Вкладка
  «Пресеты», а при ContextMenuModule — команда «Таблица → Пресеты».
  `headless:true` разрешает работу через API без UI-хоста.
- Сохранение текущего состояния, выбор разделов, просмотр состава,
  применение, обновление из текущей конфигурации, переименование,
  удаление, JSON-импорт (предпросмотр до применения), JSON-экспорт.
- Можно выбрать пресет по умолчанию: применяется один раз при монтировании
  модуля; `initialPreset` приоритетнее выбранного defaultId.
  При асинхронном получении настроек монтируйте Grid после загрузки либо
  явно вызовите API apply, когда все нужные модули установлены. Отсутствующие
  модули не подключаются автоматически и не получают состояние позднее.
- defaultId и каталог сохраняются в localStorage только при storageKey;
  задавайте разные ключи разным гридам. При storageKey ошибка записи
  каталога отображается, не выдаётся за успех.
- Управляемый каталог: `catalog` + `onChange`. Без onChange — только чтение.
  `initialCatalog` задаёт начальный каталог без controlled mode.
  Не меняйте объект каталога на месте.

## Что участвует в конфигурации

| ID | Сохраняет |
|---|---|
| sorting | Критерии и направления, порядок мультисортировки |
| filtering | Быстрые фильтры, если AdvancedFilteringModule не установлен |
| resizing | Ширину, если ColumnLayoutModule не установлен |
| column-layout | Порядок, видимость, ширину, закрепление |
| advanced-filtering | Поиск, условия, фасеты |
| formatting | Форматы и правила оформления |
| analytics | Группы, агрегаты, итоги, раскрытие и overrides |
| formulas | Только личные вычисляемые колонки |
| pivot | Настройки осей, вычисления и итогов |
| charts | Сохранённые настройки графика, не снимок или zoom |
| settings | Параметры таблицы (полный SettingsModule, не SettingsHostModule) |

Не экспортируются: данные строк, история редактирования, выделение,
скролл, открытые меню, DOM, обработчики, серверные формулы и массивы
результатов сводной/графика. Фильтры и идентификаторы групп могут содержать
пользовательские значения — учитывайте это при передаче файла.
Состояние уже вычисляемой колонки применяется по её стабильному ID, даже
если колонка создаётся формулой в том же пресете.

## Формат

```json
{
  "version": 1,
  "id": "sales",
  "name": "Продажи",
  "sections": [
    {
      "moduleId": "sorting",
      "version": 1,
      "data": [{"columnId": "profit", "direction": "desc"}]
    }
  ]
}
```

Каталог: `{version:1,defaultId:string|null,presets:GridPreset[]}`.
Скачиваемый файл — один GridPreset. Лимиты: 1 000 000 байт на пресет,
4 000 000 байт на каталог, 100 пресетов, 128 разделов, глубина 32, до
200 000 узлов. JSON без исполняемого кода, не-JSON значений,
опасных ключей прототипа или дубликатов ID. Валидация верхнего формата
и всех доступных записываемых разделов предшествует применению; используются
те же валидаторы/нормализаторы, что и у отдельных модулей. Неподдерживаемая
версия установленного записываемого раздела останавливает применение.
Неустановленные и read-only разделы пропускаются с отчётом и остаются в
исходном файле; отсутствующие в пресете разделы не сбрасываются.

## Хранение на сервере и программный API

Транспорт не является частью библиотеки. Хост загружает каталог из БД,
задаёт права доступа, обрабатывает ошибки сети и сохраняет изменения.
Например, после загрузки каталога в React:

```tsx
const apiRef = useRef<PresetApi | null>(null);
const [catalog, setCatalog] = useState<PresetCatalog>(serverCatalog);
const modules = useMemo(() => [
    ...MiniModules, SettingsModule,
    createPresetModule({
        catalog,
        onChange: setCatalog,
        apiRef,
    }),
], [catalog]);

// Далее Grid с modules. Сохранение на сервер — собственный handler:
// await saveCatalogAsync(catalog);
// apiRef.current?.capture('Фильтры', ['filtering']);
// apiRef.current?.apply(presetFromServer);
// apiRef.current?.getCatalog();
// apiRef.current?.setCatalog(catalogFromServer);
```

`apiRef.current` доступен после mount, очищается при unmount.
`capture(name,moduleIds?)` возвращает независимый snapshot; `apply(raw)`
возвращает `{applied,skipped}`, `getCatalog()` возвращает копию,
`setCatalog(raw)` валидирует и обновляет каталог.
`onApply` вызывается после dispatch операций, `onError` — при ошибке
автоприменения/записи каталога. API-ошибки бросаются вызывающему.
Контролируемые модули с onChange получают новое состояние и должны принять
его в хосте. Read-only пропускаются. Предварительная валидация не является
распределённой транзакцией: если внешние callbacks или хранилища падают
во время commit, гарантированного rollback их эффектов нет. Для общей БД
используйте серверную валидацию и контроль версий.

## Собственный модуль

```tsx
const MyModule: GridModule<Row> = {
    id: 'my.module',
    preset: ctx => ({
        version: 1,
        snapshot: ctx.getState(false),
        prepare: raw => {
            if (typeof raw !== 'boolean') throw new Error('Expected boolean');
            return () => ctx.updateState(false, () => raw);
        },
    }),
};
```

`preset` — опциональный адаптер: capture получает только snapshot, prepare
проверяет данные без изменения состояния, возвращаемый commit изменяет
состояние. `readOnly:true` означает снимок без восстановления. Возврат
undefined означает исключение раздела. Зарегистрированные кодеки Mini
`sort-rules`, `text-map` и `width-map` зарезервированы под их форматы
и используют внутреннее состояние только через контекст модуля.
Чистые API: `readGridPreset`, `readPresetCatalog`, `captureGridPreset`,
`prepareGridPreset`, `applyGridPreset`, `presetLimits`, `emptyPresetCatalog`.

Демо: /?mini → «Пресеты». Для всех разделов включите соответствующие
модули. /?mini&presetApi — пример контролируемого каталога и headless API.
