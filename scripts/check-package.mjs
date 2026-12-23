import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, writeFile, rm, readFile, mkdir, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const require = createRequire(import.meta.url);
const npm = process.env.npm_execpath;
assert.ok(npm, 'Run via npm run test:package');
const dir = await mkdtemp('./.consumer-');
const tmp = resolve(dir);
try {
    // Pack exactly the files consumers receive, then install into a separate package.
    // Peers resolve from the root development dependencies (React 18); no network needed.
    const [packed] = JSON.parse(execFileSync(process.execPath, [npm, 'pack', '--json', '--ignore-scripts', '--pack-destination', tmp], {encoding:'utf8'}));
    assert.equal(packed.name, pkg.name);
    assert.equal(packed.version, pkg.version);
    assert.ok(packed.files.some(f=>f.path==='dist/index.js'));
    assert.ok(packed.files.some(f=>f.path==='dist/style.css'));
    assert.ok(packed.files.every(f=>f.path.startsWith('dist/') || ['package.json','README.md','LICENSE','THIRD_PARTY_NOTICES.md','CHANGELOG.md'].includes(f.path)));
    const consumer = join(tmp, 'consumer');
    await mkdir(consumer);
    await writeFile(join(consumer,'package.json'), JSON.stringify({name:'painlessgrid-consumer-test',private:true,type:'module'}));
    execFileSync(process.execPath, [npm,'install','--offline','--ignore-scripts','--no-save','--package-lock=false','--legacy-peer-deps','--no-audit','--no-fund',join(tmp,packed.filename)],{cwd:consumer,stdio:'inherit'});
    const moduleFile=join(consumer,'verify.mjs');
    await writeFile(moduleFile,`
        import assert from 'node:assert/strict';
        import { DataGrid, PagedDataGrid, VirtualTable, PainlessGrid } from '${pkg.name}';
        import { defaultGridState, buildGridView } from '${pkg.name}/core';
        for(const component of [DataGrid,PagedDataGrid,VirtualTable,PainlessGrid]) assert.equal(typeof component,'function');
        assert.equal(PainlessGrid,DataGrid);
        assert.equal(buildGridView([1,2],[],defaultGridState(),undefined).rows.length,2);
    `);
    // Import resolves from consumer/node_modules, not package self-reference.
    await import(pathToFileURL(moduleFile).href);
    const file=join(consumer,'test.tsx');
    await writeFile(file,`
        import { DataGrid, PainlessGrid, type GridColumn } from '${pkg.name}';
        import '${pkg.name}/style.css';
        type Row={ id:string; price:number };
        const columns: GridColumn<Row>[] = [
            {id:'price',header:'Цена',width:120,getValue:r=>r.price,renderCell:({row})=>row.price,aggregate:'avg'}
        ];
        export const app=<><DataGrid rows={[{id:'a',price:7}]} columns={columns} getRowId={r=>r.id}/><PainlessGrid rows={[]} columns={columns} getRowId={r=>r.id}/></>;
    `);
    execFileSync(process.execPath,[require.resolve('typescript/bin/tsc'),'--strict','--noEmit','--target','ES2022','--module','NodeNext','--jsx','react-jsx','--noUncheckedSideEffectImports','--exactOptionalPropertyTypes',file],{stdio:'inherit'});
    const browser=await build({entryPoints:[file],outdir:consumer,bundle:true,write:false,jsx:'automatic'});
    assert.ok(browser.outputFiles.some(f=>f.path.endsWith('.css')&&f.text.includes('.dg__status')));
    const core=await build({stdin:{contents:`export * from "${pkg.name}/core";`,resolveDir:consumer},bundle:true,write:false,platform:'neutral',format:'esm',metafile:true});
    assert.ok(Object.keys(core.metafile.inputs).every(path=>!/(?:^|\/)node_modules\/(?:react|react-dom|scheduler)(?:\/|$)/.test(path)));
    if (process.env.PACKAGE_DEST) {
        const destination=resolve(process.env.PACKAGE_DEST);
        await mkdir(destination,{recursive:true});
        await copyFile(join(tmp,packed.filename),join(destination,packed.filename));
    }
    console.log('Package OK — actual npm tarball, installed consumer, ESM, TypeScript, CSS, headless core.');
} finally { await rm(tmp,{recursive:true,force:true}); }
