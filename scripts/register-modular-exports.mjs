// Run once after copying the modular source update to an existing checkout.
// Do not rewrite version, registry, scripts, dependencies, lockfile or workflows.
import { readFile, writeFile } from 'node:fs/promises';
const filename = new URL('../package.json', import.meta.url);
const pkg = JSON.parse(await readFile(filename, 'utf8'));
if (pkg.name !== '@izoklinal/painlessgrid') throw new Error('Run in the PainlessGrid repository');
const paths = {
    base: 'base',
    sorting: 'modules/sorting',
    filtering: 'modules/filtering',
    'advanced-filtering': 'modules/advanced-filtering',
    formatting: 'modules/formatting',
    analytics: 'modules/analytics',
    editing: 'modules/editing',
    formulas: 'modules/formulas',
    pivot: 'modules/pivot',
    charts: 'modules/charts',
    presets: 'modules/presets',
    resizing: 'modules/resizing',
    status: 'modules/status',
    excel: 'modules/excel',
    'row-selection': 'modules/row-selection',
    'row-layout': 'modules/row-layout',
    'tree-data': 'modules/tree-data',
    'data-source': 'modules/data-source',
    worker: 'modules/worker',
    'worker-runtime': 'worker-runtime',
    'worker-client': 'workerDataSource',
    'range-selection': 'modules/range-selection',
    keyboard: 'modules/keyboard',
    'column-layout': 'modules/column-layout',
    clipboard: 'modules/clipboard',
    'context-menu': 'modules/context-menu',
    settings: 'modules/settings',
    'presets/mini': 'presets/mini',
};
pkg.exports ??= {};
for (const [key, file] of Object.entries(paths)) {
    pkg.exports['./' + key] = { types: './dist/' + file + '.d.ts', import: './dist/' + file + '.js' };
    if (!['status','worker-runtime','worker-client'].includes(key)) pkg.exports['./' + key + '.css'] = { types: './dist/' + file + '.css.d.ts', default: './dist/' + file + '.css' };
}
await writeFile(filename, JSON.stringify(pkg, null, 2) + '\n');
console.log('Modular exports registered. Existing package version and registry preserved.');

// Add documentation without overwriting the checkout's existing registry/release notes.
const readmePath = new URL('../README.md', import.meta.url);
const readme = await readFile(readmePath, 'utf8');
if (!readme.includes('## Модульный Grid')) {
    await writeFile(readmePath, readme.trimEnd() + '\n\n## Модульный Grid\n\n' +
        'Лёгкая виртуализированная таблица: подключайте только нужные модули. Полный DataGrid сохраняет прежний API.\n\n' +
        '```tsx\n' +
        "import { Grid } from '@izoklinal/painlessgrid/base';\n" +
        "import { MiniModules } from '@izoklinal/painlessgrid/presets/mini';\n" +
        "import '@izoklinal/painlessgrid/base.css';\n" +
        "import '@izoklinal/painlessgrid/presets/mini.css';\n\n" +
        '<Grid rows={rows} columns={columns} getRowId={getRowId} modules={MiniModules} />\n' +
        '```\n\n' +
        'Mini включает сортировку, быстрые фильтры, изменение ширины и статус. Отдельные entrypoints: /sorting, /filtering, /resizing, /status, /excel; для модулей с UI импортируйте соответствующий .css. См. [контракты и ограничения](docs/modular-grid.md).\n');
}
const changelogPath = new URL('../CHANGELOG.md', import.meta.url);
const changelog = await readFile(changelogPath, 'utf8');
const item = '- Добавлен экспериментальный модульный Grid: базовая виртуализация, Mini preset, отдельные модули сортировки, фильтрации, изменения ширины, статуса и Excel; бюджет JS/CSS в проверке npm-пакета. Старый DataGrid сохранён.';
if (!changelog.includes(item)) {
    const heading = /^## Unreleased\s*$/m;
    const updated = heading.test(changelog)
        ? changelog.replace(heading, '## Unreleased\n\n' + item + '\n')
        : changelog.replace(/^# [^\n]+\n/, match => match + '\n## Unreleased\n\n' + item + '\n');
    await writeFile(changelogPath, updated);
}

const selectionItem = '- Модульный Grid: RowSelectionModule, RangeSelectionModule, KeyboardModule, ClipboardModule; отдельное состояние взаимодействий, виртуальное выделение и TSV.';
const latestChangelog = await readFile(changelogPath, 'utf8');
if (!latestChangelog.includes(selectionItem)) {
    await writeFile(changelogPath, latestChangelog.replace(/^## Unreleased\s*$/m, '## Unreleased\n\n' + selectionItem + '\n'));
}
const selectionReadme = await readFile(readmePath, 'utf8');
if (!selectionReadme.includes('### Модули выделения')) {
    await writeFile(readmePath, selectionReadme.trimEnd() + '\n\n### Модули выделения\n\n' +
        'Подключайте /row-selection, /range-selection, /keyboard, /clipboard и соответствующие .css отдельно. Mini остаётся неизменным. См. [руководство](docs/modular-selection.md).\n');
}

const layoutItem = '- Модульный Grid: ColumnLayoutModule — порядок и перетаскивание колонок, закрепление, видимость, категории, сохранение ширины и конфигурации.';
const layoutChangelog = await readFile(changelogPath, 'utf8');
if (!layoutChangelog.includes(layoutItem)) await writeFile(changelogPath, layoutChangelog.replace(/^## Unreleased\s*$/m, '## Unreleased\n\n' + layoutItem + '\n'));
const layoutReadme = await readFile(readmePath, 'utf8');
if (!layoutReadme.includes('### Управление колонками')) await writeFile(readmePath, layoutReadme.trimEnd() + '\n\n### Управление колонками\n\n' +
    'Подключайте /column-layout и /column-layout.css отдельно. Фабрика createColumnLayoutModule({ storageKey }) сохраняет настройки конкретного грида. См. [руководство](docs/modular-column-layout.md).\n');

const surfacesItem = '- Модульный Grid: ContextMenuModule и SettingsModule, контекстные команды и вкладки от подключённых модулей, сохранение параметров таблицы.';
const surfacesChangelog = await readFile(changelogPath, 'utf8');
if (!surfacesChangelog.includes(surfacesItem)) await writeFile(changelogPath, surfacesChangelog.replace(/^## Unreleased\s*$/m, '## Unreleased\n\n' + surfacesItem + '\n'));
const surfacesReadme = await readFile(readmePath, 'utf8');
if (!surfacesReadme.includes('### Модульные меню и настройки')) await writeFile(readmePath, surfacesReadme.trimEnd() + '\n\n### Модульные меню и настройки\n\n' +
    'Подключайте /context-menu, /settings и соответствующие .css отдельно. Модули предоставляют свои команды и вкладки. См. [руководство](docs/modular-surfaces.md).\n');

const advancedItem='- Модульный Grid: AdvancedFilteringModule — типизированные условия, И/ИЛИ, фасеты, поиск, сохранение и управляемое состояние.';
const advancedChangelog=await readFile(changelogPath,'utf8');
if(!advancedChangelog.includes(advancedItem))await writeFile(changelogPath,advancedChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+advancedItem+'\n'));
const advancedReadme=await readFile(readmePath,'utf8');
if(!advancedReadme.includes('### Расширенная фильтрация'))await writeFile(readmePath,advancedReadme.trimEnd()+'\n\n### Расширенная фильтрация\n\n'+
    'Подключайте /advanced-filtering и /advanced-filtering.css. Расширенный модуль заменяет быстрые фильтры Mini при совместной установке. См. [руководство](docs/modular-advanced-filtering.md).\n');

const advancedUiItem='- Модульный Grid: компактный быстрый фильтр с кнопкой-воронкой и немодальным редактором условий/значений; быстрый поиск сочетается с расширенными фильтрами.';
const advancedUiChangelog=await readFile(changelogPath,'utf8');
if(!advancedUiChangelog.includes(advancedUiItem))await writeFile(changelogPath,advancedUiChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+advancedUiItem+'\n'));

const formatItem='- Модульный Grid: FormattingModule — цвет столбцов, форматы чисел и дат, условное форматирование на основе отфильтрованных строк.';
const formatChangelog=await readFile(changelogPath,'utf8');
if(!formatChangelog.includes(formatItem))await writeFile(changelogPath,formatChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+formatItem+'\n'));
const formatReadme=await readFile(readmePath,'utf8');
if(!formatReadme.includes('### Оформление'))await writeFile(readmePath,formatReadme.trimEnd()+'\n\n### Оформление\n\nПодключайте /formatting и /formatting.css. Форматы и правила сохраняются отдельно от макета. См. [руководство](docs/modular-formatting.md).\n');

const analyticsItem='- Модульный Grid: AnalyticsModule — общие и групповые итоги, группировка, сортировка по агрегатам, выбор и копирование итогов; кнопка настроек всегда доступна по умолчанию.';
const analyticsChangelog=await readFile(changelogPath,'utf8');
if(!analyticsChangelog.includes(analyticsItem))await writeFile(changelogPath,analyticsChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+analyticsItem+'\n'));
const analyticsReadme=await readFile(readmePath,'utf8');
if(!analyticsReadme.includes('### Итоги и группировка'))await writeFile(readmePath,analyticsReadme.trimEnd()+'\n\n### Итоги и группировка\n\nПодключайте /analytics и /analytics.css. См. [руководство](docs/modular-analytics.md).\n');

const dependencyItem='- Модульный Grid: requiresAny/optional/conflicts/requiresUI/headless, публичный resolveModules и минимальный SettingsHostModule; проверка доступности управления Analytics/Formatting.';
const dependencyChangelog=await readFile(changelogPath,'utf8');
if(!dependencyChangelog.includes(dependencyItem))await writeFile(changelogPath,dependencyChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+dependencyItem+'\n'));
const dependencyReadme=await readFile(readmePath,'utf8');
if(!dependencyReadme.includes('### Зависимости модулей'))await writeFile(readmePath,dependencyReadme.trimEnd()+'\n\n### Зависимости модулей\n\nМодули явно объявляют обязательные, альтернативные, опциональные зависимости и UI-хосты. См. [зависимости и headless](docs/modular-dependencies.md).\n');

const editingItem='- Модульный Grid: EditingModule — отдельное редактирование ячеек, валидация, атомарная вставка, заполнение, undo/redo и пересчёт аналитики.';
const editingChangelog=await readFile(changelogPath,'utf8');
if(!editingChangelog.includes(editingItem))await writeFile(changelogPath,editingChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+editingItem+'\n'));
const editingReadme=await readFile(readmePath,'utf8');
if(!editingReadme.includes('### Редактирование ячеек'))await writeFile(readmePath,editingReadme.trimEnd()+'\n\n### Редактирование ячеек\n\nПодключайте /editing и /editing.css. Локальные транзакции, валидация, массовая вставка и undo/redo без обязательных модулей. См. [руководство](docs/modular-editing.md).\n');

const formulasItem='- Модульный Grid: FormulaModule — личные и общие вычисляемые колонки, редактор с подсказками, агрегатные выражения и динамические схемы, интеграция с query pipeline.';
const formulasChangelog=await readFile(changelogPath,'utf8');
if(!formulasChangelog.includes(formulasItem))await writeFile(changelogPath,formulasChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+formulasItem+'\n'));
const formulasReadme=await readFile(readmePath,'utf8');
if(!formulasReadme.includes('### Вычисляемые колонки (FormulaModule)'))await writeFile(readmePath,formulasReadme.trimEnd()+'\n\n### Вычисляемые колонки (FormulaModule)\n\nПодключайте /formulas и /formulas.css. Личные и общие схемы, безопасный редактор формул и агрегатные итоги. См. [руководство](docs/modular-formulas.md).\n');

const pivotItem='- Модульный Grid: PivotModule — сводная таблица с формулами итогов, сортировкой, сохранением конфигурации и XLSX.';
const pivotChangelog=await readFile(changelogPath,'utf8');
if(!pivotChangelog.includes(pivotItem))await writeFile(changelogPath,pivotChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+pivotItem+'\n'));
const pivotReadme=await readFile(readmePath,'utf8');
if(!pivotReadme.includes('### Сводная таблица (PivotModule)'))await writeFile(readmePath,pivotReadme.trimEnd()+'\n\n### Сводная таблица (PivotModule)\n\nПодключайте /pivot и /pivot.css вместе с SettingsHostModule или SettingsModule. См. [руководство](docs/modular-pivot.md).\n');

const chartItem='- Модульный Grid: ChartModule — графики по выделению, фильтрованным данным, итогам групп и снимку сводной, сравнение рядов, масштаб и SVG.';
const chartChangelog=await readFile(changelogPath,'utf8');
if(!chartChangelog.includes(chartItem))await writeFile(changelogPath,chartChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+chartItem+'\n'));
const chartReadme=await readFile(readmePath,'utf8');
if(!chartReadme.includes('### Графики (ChartModule)'))await writeFile(readmePath,chartReadme.trimEnd()+'\n\n### Графики (ChartModule)\n\nПодключайте /charts и /charts.css вместе с SettingsHostModule или SettingsModule. См. [руководство](docs/modular-charts.md).\n');

const presetItem='- Модульный Grid: PresetModule — единая конфигурация подключённых модулей, частичные пресеты, каталог, JSON, пресет по умолчанию и API для серверного хранения.';
const presetChangelog=await readFile(changelogPath,'utf8');
if(!presetChangelog.includes(presetItem))await writeFile(changelogPath,presetChangelog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+presetItem+'\n'));
const presetReadme=await readFile(readmePath,'utf8');
if(!presetReadme.includes('### Пресеты (PresetModule)'))await writeFile(readmePath,presetReadme.trimEnd()+'\n\n### Пресеты (PresetModule)\n\nПодключайте /presets и /presets.css вместе с SettingsHostModule или SettingsModule. См. [руководство](docs/modular-presets.md).\n');

const rowLayoutItem='- Модульный Grid: RowLayoutModule — закрепление, индивидуальные высоты, вложенные детали, массовое раскрытие, интеграция с группировкой и пресетами.';
const rowLayoutChangelog=await readFile(changelogPath,'utf8');
if(!rowLayoutChangelog.includes(rowLayoutItem)){
    const heading=/^## Unreleased\s*$/m;
    const updated=heading.test(rowLayoutChangelog)
        ? rowLayoutChangelog.replace(heading,'## Unreleased\n\n'+rowLayoutItem+'\n')
        : rowLayoutChangelog.replace(/^# [^\n]+\n/,match=>match+'\n## Unreleased\n\n'+rowLayoutItem+'\n');
    await writeFile(changelogPath,updated);
}
const rowLayoutReadme=await readFile(readmePath,'utf8');
if(!rowLayoutReadme.includes('### Макет строк (RowLayoutModule)'))await writeFile(readmePath,rowLayoutReadme.trimEnd()+'\n\n### Макет строк (RowLayoutModule)\n\nПодключайте /row-layout и /row-layout.css. Закрепление, высоты, вложенные детали и состояние в пресетах. См. [руководство](docs/modular-row-layout.md).\n');

const sourceItem='- Модульный Grid: DataSourceModule — серверная пагинация, глобальная сортировка/фильтрация, отмена запросов и повторная загрузка.';
const sourceLog=await readFile(changelogPath,'utf8');
if(!sourceLog.includes(sourceItem))await writeFile(changelogPath,sourceLog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+sourceItem+'\n'));
const sourceReadme=await readFile(readmePath,'utf8');
if(!sourceReadme.includes('### Серверный источник (DataSourceModule)'))await writeFile(readmePath,sourceReadme.trimEnd()+'\n\n### Серверный источник (DataSourceModule)\n\nПодключайте /data-source и /data-source.css. Сервер выполняет запросы по всему набору данных, Grid виртуализирует текущую страницу. См. [руководство](docs/modular-data-source.md).\n');

const workerItem='- Модульный Grid: WorkerModule — фоновые фильтрация/сортировка, кэш запроса, постраничный результат, отмена и управление жизненным циклом.';
const workerLog=await readFile(changelogPath,'utf8');
if(!workerLog.includes(workerItem))await writeFile(changelogPath,workerLog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+workerItem+'\n'));
const workerReadme=await readFile(readmePath,'utf8');
if(!workerReadme.includes('### Web Worker (WorkerModule)'))await writeFile(readmePath,workerReadme.trimEnd()+'\n\n### Web Worker (WorkerModule)\n\nПодключайте /worker и /worker.css; выделенный worker использует /worker-runtime, транспорт без React доступен через /worker-client. См. [руководство](docs/modular-worker.md).\n');

const treeItem='- Модульный Grid: TreeDataModule — иерархические данные, фильтрация с предками, сортировка соседних узлов и независимое раскрытие.';
const treeLog=await readFile(changelogPath,'utf8');
if(!treeLog.includes(treeItem))await writeFile(changelogPath,treeLog.replace(/^## Unreleased\s*$/m,'## Unreleased\n\n'+treeItem+'\n'));
const treeReadme=await readFile(readmePath,'utf8');
if(!treeReadme.includes('### Дерево (TreeDataModule)'))await writeFile(readmePath,treeReadme.trimEnd()+'\n\n### Дерево (TreeDataModule)\n\nПодключайте /tree-data и /tree-data.css. См. [руководство](docs/modular-tree-data.md).\n');
