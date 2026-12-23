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
    resizing: 'modules/resizing',
    status: 'modules/status',
    excel: 'modules/excel',
    'presets/mini': 'presets/mini',
};
pkg.exports ??= {};
for (const [key, file] of Object.entries(paths)) {
    pkg.exports['./' + key] = { types: './dist/' + file + '.d.ts', import: './dist/' + file + '.js' };
    if (key !== 'status') pkg.exports['./' + key + '.css'] = { types: './dist/' + file + '.css.d.ts', default: './dist/' + file + '.css' };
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
