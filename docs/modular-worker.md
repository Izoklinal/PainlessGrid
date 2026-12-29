# WorkerModule

Фоновые фильтрация, сортировка и пагинация большого **локального** набора.
Это альтернативный поставщик данных того же Grid, использующий контракт DataSource.
Он не требует обязательной настройки сервера и не блокирует главный поток
на время сортировки/фильтрации. Старый PagedDataGrid и его workerSource не меняются.

## Подключение (Vite / Webpack с поддержкой Worker URL)

Создайте файл worker.ts в своём приложении:

```ts
import { installWorkerRuntime } from '@izoklinal/painlessgrid/worker-runtime';

installWorkerRuntime();
```

Компонент:

```tsx
import { Grid, type GridColumn } from '@izoklinal/painlessgrid/base';
import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';
import { useWorkerModule, type WorkerColumn } from '@izoklinal/painlessgrid/worker';
import '@izoklinal/painlessgrid/base.css';
import '@izoklinal/painlessgrid/presets/mini.css';
import '@izoklinal/painlessgrid/worker.css';

type Row = { id: number; brand: string; price: number };
const columns: GridColumn<Row>[] = [
    { id: 'id', header: 'ID', width: 100, getValue: row => row.id },
    { id: 'brand', header: 'Бренд', width: 150, getValue: row => row.brand },
    { id: 'price', header: 'Цена', width: 120, getValue: row => row.price },
];
const workerColumns: WorkerColumn<Row>[] = [
    { id: 'id', field: 'id' },
    { id: 'brand', field: 'brand' },
    { id: 'price', field: 'price' },
];
const createWorker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

export function Products({ rows }: { rows: readonly Row[] }) {
    const worker = useWorkerModule({ rows, columns: workerColumns, createWorker, pageSize: 100 });
    return <Grid rows={[]} columns={columns} getRowId={row => row.id} modules={[...MiniModules, worker]} />;
}
```

В React-хосте передавайте стабильные ссылки на rows, workerColumns, createWorker
(через useMemo/useCallback или вне компонента). Замена rows/schema/factory создаёт
новый источник; неизменяемые снимки обязательны. Старый Worker завершается при
замене источника или размонтировании владельца хука. Инициализация ленивая:
первый запрос запускает Worker и передаёт набор через structured clone. В Grid
rows остаётся пустым, полученная страница подставляется модулем.

Worker-контракт не передаёт функции, React-компоненты или исполняемый код из
прикладных данных. WorkerColumn.id совпадает с id в Grid; field — строковое
имя собственного свойства исходной строки. Поле может содержать number,
string, boolean, Date, null или undefined. Для сортировки/фильтрации нужны те же
сырые значения, что у getValue в Grid. Указывайте sortable/filterable:false
в обеих схемах при отключении возможностей. Для вычисляемых getValue подготовьте
поле в наборе либо реализуйте свой Worker на контракте ниже. В глобальном
поиске участвуют только workerColumns с filterable !== false.
Данные должны быть structured-clone-совместимыми, включая все поля строк,
а не только объявленные колонки. Сохраняйте стабильные уникальные row ID.

## Жизненный цикл и протокол

- `createWorker` создаёт новый выделенный Worker, не переиспользуемый другим
  источником. Приложение само выбирает способ сборки worker-файла и политику CSP.
  В демо используется Blob только ради автономного HTML; библиотека Blob не создаёт.
- `init` отправляет снимок rows/columns один раз; ответ ready. Затем query(id, request)
  и result(id, page) либо error(id, message). Runtime использует общий движок
  Mini/AdvancedFiltering и стабильный sorter. Кэшируется одна глобальная
  отфильтрованная/отсортированная выборка по содержимому query без offset/limit.
  При переходе между страницами копируется только соответствующий срез.
- Одновременно выполняется не больше одного запроса; очередь хранит лишь последний.
  AbortSignal отклоняет promise немедленно; устаревшие ответы не отображаются.
  Синхронный CPU-bound sort уже запущенного запроса не прерывается по AbortSignal:
  Worker заканчивает его, после чего начинает последнюю ожидающую задачу.
- timeoutMs по умолчанию 30000 мс на инициализацию или одну выполняемую задачу
  (0 — отключить). Ошибка Worker, ошибка передачи или тайм-аут завершают экземпляр,
  следующий запрос запускает новый; обычная ошибка запроса оставляет Worker живым.
- Revision изменяет запрос и сбрасывает текущую страницу, но не пересылает неизменённый
  набор и не сбрасывает кэш. Для изменения данных передайте новую ссылку на rows.
- Размер/номера страниц из DataSourceOptions, debounce и повтор запросов работают
  так же, как при серверном источнике. WorkerModule использует id data-source,
  поэтому одновременная установка с DataSourceModule отвергается как duplicate.
- Для нереактового транспорта: `createWorkerDataSource` из /worker-client возвращает
  `{source, dispose}`; dispose завершает Worker и отклоняет незавершённые promises.
  Последующий вызов source создаёт новый. Один handle предназначен для одного грида
  (last-request-wins). Протокол экспортируется из /worker-client и /core; чистый
  createWorkerPageReader из /core принимает DataColumn/getValue, определённые внутри
  worker-файла, а не функции, переданные из главного потока.
- installWorkerRuntime устанавливается внутри Worker, а не на window.
  createWorkerMessageHandler предоставляет тот же протокол для собственного хоста.

## Границы этапа

Глобальны сортировка, быстрые и расширенные фильтры, включая поиск по нескольким
колонкам. Группы, HAVING, итоги, сводная, фасеты, графики и экспорт остаются
по загруженной странице, как в DataSource. Формулы и редактирование пока
несовместимы. Это не бесконечный скролл и не серверная выгрузка.
Исходные rows остаются у приложения, снимок находится в Worker: память
потребляется в обеих средах, первичный structured clone может занять время
в главном потоке. Сортировка/фильтрация последующих запросов выполняются в фоне.
При смене крупного набора старый Worker завершится, кэш будет удалён.
