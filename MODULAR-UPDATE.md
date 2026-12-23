# Обновление PainlessGrid — модульное ядро (подготовка к 0.5)

Архив содержит только изменённые и новые файлы отдельного проекта PainlessGrid.
Он намеренно не содержит wbMonitor, .git, dist, node_modules, package.json, package-lock.json, .npmrc, .github или готовых публикаций.

## Установка в текущий checkout

1. Создать ветку от актуального master. Убедиться, что нет несохранённых изменений.
2. Распаковать архив в корень PainlessGrid (поверх указанных исходников, тестов и документации).
3. Из корня выполнить:

```powershell
node scripts/register-modular-exports.mjs
npm ci
npm run verify
npx playwright install chromium
npm run test:e2e
npm run build:demo
npm run test:offline
npm run bench
npm run demo
```

Скрипт регистрирует новые subpath exports в существующем package.json и дописывает раздел README/запись Unreleased в CHANGELOG, не меняет номер версии, реестр, зависимости, lockfile, release workflow. Его можно запускать повторно.

Открыть http://localhost:4187/?mini. Проверить переключатели, состояние двух независимых таблиц, экспорт и наборы 10, 1000, 100000 строк. Полный грид доступен по ссылке.

Проверить git diff, затем PR. Публикация 0.5.0 и тестирование wbMonitor выполняются после подтверждения — в этом обновлении не меняются существующие продакшн-версии.

## Что изменено

- src/base.ts, src/modular/: единый Grid, типы и локальная регистрация модулей, зависимостей и вкладов в UI.
- src/modules/: sorting, filtering, resizing, status, excel. src/presets/: Mini.
- src/engine/values.ts, filtering.ts, sorting.ts: узкие общие функции; src/gridModel.ts использует их и сохраняет свои прежние экспорты.
- scripts/build.mjs и scripts/check-package.mjs: новая разбивка JS/CSS, ESM, проверка типов, графа зависимостей, gzip-бюджетов реального установленного пакета.
- Demo, unit и E2E тесты, API документация и ADR.

## Проверка на момент передачи

35 unit tests, 18 E2E tests, verify, demo build, offline demo, bench до 1 000 000 строк — прошли.
Тесты выполнены на доступных локальных зависимостях и Chromium 141; чистый npm ci --offline в отдельном временном каталоге не прошёл из-за отсутствия в npm cache tarball TypeScript 5.9.3 (ENOTCACHED), а не ошибки кода. Обычная установка браузера из сети в этой среде недоступна, использован локальный Chromium. npm-публикация и интеграция в wbMonitor не проводились.

Подробный контракт: docs/modular-grid.md.
