import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { build } from 'esbuild';
import { DataGrid, PagedDataGrid, VirtualTable } from 'virtual-table-react';
import { defaultGridState, buildGridView } from 'virtual-table-react/core';

for (const component of [DataGrid, PagedDataGrid, VirtualTable]) assert.equal(typeof component, 'function');
assert.equal(buildGridView([1, 2], [], defaultGridState(), undefined).rows.length, 2);
const require = createRequire(import.meta.url);
const dir = await mkdtemp('./.consumer-');
try {
    const file = dir + '/test.tsx';
    await writeFile(file, `
        import { DataGrid, type GridColumn } from 'virtual-table-react';
        import 'virtual-table-react/style.css';
        type Row = { id: string; price: number };
        const columns: GridColumn<Row>[] = [
            { id: 'price', header: 'Цена', width: 120, getValue: r => r.price,
              renderCell: ({ row }) => row.price, aggregate: 'avg' }
        ];
        export const app = <DataGrid rows={[{ id: 'a', price: 7 }]} columns={columns} getRowId={r => r.id} />;
    `);
    execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--strict', '--noEmit',
        '--target', 'ES2022', '--module', 'NodeNext', '--jsx', 'react-jsx',
        '--noUncheckedSideEffectImports', '--exactOptionalPropertyTypes', file], {stdio:'inherit'});
    const browser = await build({entryPoints:[file], outdir:dir, bundle:true, write:false, jsx:'automatic'});
    assert.ok(browser.outputFiles.some(f=>f.path.endsWith('.css') && f.text.includes('.dg__status')));
    const core = await build({stdin:{contents:'export * from "virtual-table-react/core";',resolveDir:process.cwd()},
        bundle:true, write:false, platform:'neutral', format:'esm', metafile:true});
    assert.ok(!Object.keys(core.metafile.inputs).some(path=>path.includes('node_modules/')));
    console.log('Package OK — ESM, TypeScript consumer, browser CSS and standalone core.');
} finally {
    await rm(dir,{recursive:true,force:true});
}
