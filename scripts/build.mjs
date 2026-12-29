import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dir = 'src/';
await rm('dist', { recursive: true, force: true });
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.json'], { stdio: 'inherit' });

await build({
    entryPoints: [dir + 'index.ts', dir + 'core.ts', dir + 'base.ts', dir + 'worker-runtime.ts', dir + 'workerDataSource.ts', dir + 'modules/worker.ts',
        ...['sorting', 'filtering', 'advanced-filtering', 'formatting', 'analytics', 'editing', 'formulas', 'pivot', 'charts', 'presets', 'resizing', 'status', 'excel', 'row-selection', 'row-layout', 'tree-data', 'data-source', 'range-selection', 'clipboard', 'keyboard', 'column-layout', 'context-menu', 'settings'].map(name => dir + 'modules/' + name + '.tsx'),
        dir + 'presets/mini.ts'],
    outbase: dir,
    bundle: true, format: 'esm', splitting: true, outdir: 'dist',
    platform: 'neutral', external: ['react', 'react-dom', 'react/jsx-runtime'],
    target: 'es2022',
});
await rename('dist/index.css', 'dist/style.css');
// JS style imports are extracted into explicit CSS entrypoints. Declarations
// need no internal CSS side-effect imports; each public CSS path has a stub.
for (const file of await readdir('dist', { recursive: true })) {
    if (file.endsWith('.d.ts')) {
        const path = 'dist/' + file;
        const types = await readFile(path, 'utf8');
        await writeFile(path, types.replace(/^import ['"].+\.css['"];\r?\n/gm, ''));
    }
    if (file.endsWith('.css')) await writeFile('dist/' + file + '.d.ts', 'export {};\n');
}
