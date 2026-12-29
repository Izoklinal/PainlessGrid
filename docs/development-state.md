# PainlessGrid — текущий срез разработки

## 0.6
RowLayout, DataSource, Worker, TreeData — реализованы.
Следом MasterDetail, Export, полная регрессия и релиз.
wbMonitor не менять до публикации и отдельного этапа интеграции.
Номер версии пакета не менять при промежуточных обновлениях.

## Быстрый маршрут по коду
- src/modular/Grid.tsx — композиция query/layout/interaction; типы рядом.
- src/VirtualTable.tsx + src/model.ts — виртуализация, строки и колонки.
- src/modules/* — независимые React-модули, двигатели в src/engine/*.
- src/core.ts — headless, не импортирует React.
- scripts/register-modular-exports.mjs — exports и идемпотентные README/CHANGELOG.
- scripts/build.mjs / check-package.mjs — сборка и реальные consumer imports, budgets.
- demo/mini.tsx — маршруты тестовых конфигураций, e2e/modular-*.spec.ts.
- docs/architecture.md / docs/adr — подробности решений; читать только нужные разделы.

## Инварианты
Стабильные уникальные ID; данные immutable; raw values для query/exports;
не выполнять произвольный код. Base/Mini не импортируют опциональные модули.
Query pipeline: transformRows → deriveColumns → filterRows → completeFilteredRows
→ sortRows → orderQueriedRows → layoutColumns → decorateColumns.
Один buildRowPresentation, затем enhanceRowPresentation и interaction columns.
Remote query обходит локальные фильтры и сортировки. TreeData несовместим с remote
и Analytics; RowLayout только меняет геометрию дерева, без собственных детей.

## Режимы работы (согласовано с владельцем)
Economy: точечные правки и затронутые тесты.
Standard (по умолчанию): минимально необходимый контекст, typecheck,
новые/затронутые unit/E2E, сборка/контракт при изменении публичного API.
Release: все проверки AGENTS.md, включая полный e2e/offline/bench и npm pack.
Если меняется ядро, прогонять полный unit suite; CI проверяет полную регрессию.
Не заявлять непройденные тесты как успешные. Не тратить контекст на повторное
чтение нерелевантных модулей. Архив только изменений; без dist/lock/version.
