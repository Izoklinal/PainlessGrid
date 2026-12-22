import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dir = 'src/';
await rm('dist', { recursive: true, force: true });
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.json'], { stdio: 'inherit' });

await build({
    entryPoints: [dir + 'index.ts', dir + 'core.ts'],
    bundle: true, format: 'esm', splitting: true, outdir: 'dist',
    platform: 'neutral', external: ['react', 'react-dom', 'react/jsx-runtime'],
    target: 'es2022',
});
await rename('dist/index.css', 'dist/style.css');
// Both internal style imports are bundled into the explicit style.css entry.
for (const name of ['DataGrid', 'VirtualTable']) {
    const file = 'dist/' + name + '.d.ts';
    const types = await readFile(file, 'utf8');
    await writeFile(file, types.replace(/^import ['"].+\.css['"];\r?\n/gm, ''));
}
await writeFile('dist/style.css.d.ts', 'export {};\n');
