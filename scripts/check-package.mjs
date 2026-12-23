import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, writeFile, rm, readFile, mkdir, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';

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
        import { Grid } from '${pkg.name}/base';
        import { MiniModules } from '${pkg.name}/presets/mini';
        import { ExcelModule } from '${pkg.name}/excel';
        assert.equal(typeof Grid, 'function');
        assert.deepEqual(MiniModules.map(m=>m.id), ['sorting','filtering','resizing','status']);
        assert.equal(ExcelModule.id, 'excel');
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
        import { Grid, type GridColumn as MiniColumn, type GridModule } from '${pkg.name}/base';
        import { MiniModules } from '${pkg.name}/presets/mini';
        import { ExcelModule } from '${pkg.name}/excel';
        import '${pkg.name}/base.css';
        import '${pkg.name}/presets/mini.css';
        import '${pkg.name}/excel.css';
        type Row={ id:string; price:number };
        const columns: GridColumn<Row>[] = [
            {id:'price',header:'Цена',width:120,getValue:r=>r.price,renderCell:({row})=>row.price,aggregate:'avg'}
        ];
        const miniColumns: MiniColumn<Row>[] = [{id:'price',header:'Цена',width:120,getValue:r=>r.price}];
        const custom: GridModule<Row>={id:'custom',renderStatus:({rows})=>rows.length};
        export const app=<><Grid rows={[{id:'a',price:7}]} columns={miniColumns} getRowId={r=>r.id} modules={[...MiniModules,ExcelModule,custom]}/><DataGrid rows={[{id:'a',price:7}]} columns={columns} getRowId={r=>r.id}/><PainlessGrid rows={[]} columns={columns} getRowId={r=>r.id}/></>;
    `);
    execFileSync(process.execPath,[require.resolve('typescript/bin/tsc'),'--strict','--noEmit','--target','ES2022','--module','NodeNext','--jsx','react-jsx','--noUncheckedSideEffectImports','--exactOptionalPropertyTypes',file],{stdio:'inherit'});
    const browser=await build({entryPoints:[file],outdir:consumer,bundle:true,write:false,jsx:'automatic'});
    assert.ok(browser.outputFiles.some(f=>f.path.endsWith('.css')&&f.text.includes('.dg__status')));
    const core=await build({stdin:{contents:`export * from "${pkg.name}/core";`,resolveDir:consumer},bundle:true,write:false,platform:'neutral',format:'esm',metafile:true});
    assert.ok(Object.keys(core.metafile.inputs).every(path=>!/(?:^|\/)node_modules\/(?:react|react-dom|scheduler)(?:\/|$)/.test(path)));
    // Validate the actual generated ESM dependency graph, even before consumer tree shaking.
    const dist = join(consumer, 'node_modules', ...pkg.name.split('/'), 'dist');
    async function staticGraph(entry) {
        const seen = new Set();
        async function visit(path) {
            if (seen.has(path)) return '';
            seen.add(path);
            const code = await readFile(path, 'utf8');
            let result = code;
            for (const match of code.matchAll(/(?:from\s+|import\s+)["'](\.{1,2}\/[^"']+\.js)["']/g)) {
                result += await visit(resolve(path, '..', match[1]));
            }
            return result;
        }
        return visit(join(dist, entry));
    }
    const baseGraph = await staticGraph('base.js');
    assert.ok(!/function (compileFormulas|createGridSorter|compileFilter|buildXlsx)\(/.test(baseGraph));
    const miniGraph = await staticGraph('presets/mini.js');
    assert.ok(!/function (compileFormulas|buildXlsx)\(/.test(miniGraph));
    assert.ok(!miniGraph.includes('dg__status'));
    // Measure real consumer bundles including CSS, not source file or tarball size.
    // React/ReactDOM are external (same dependencies for every variant).
    const cases = [
        ['base', `import {Grid} from "${pkg.name}/base";`, 'Grid', ['base.css']],
        ['sorting', `import {Grid} from "${pkg.name}/base"; import {SortingModule} from "${pkg.name}/sorting";`, '[Grid,SortingModule]', ['base.css','sorting.css']],
        ['mini', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini";`, '[Grid,MiniModules]', ['base.css','presets/mini.css']],
        ['mini+excel', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {ExcelModule} from "${pkg.name}/excel";`, '[Grid,MiniModules,ExcelModule]', ['base.css','presets/mini.css','excel.css']],
        ['full', `import {DataGrid} from "${pkg.name}";`, 'DataGrid', ['style.css']],
    ];
    const sizes = [];
    for (const [name, imports, expression, cssFiles] of cases) {
        const bundle = await build({
            stdin: {contents: imports + '\n' + cssFiles.map(css=>`import "${pkg.name}/${css}";`).join('\n') + '\nexport default '+expression, resolveDir:consumer},
            bundle:true, write:false, minify:true, format:'esm', outdir:consumer,
            external:['react','react-dom','react/jsx-runtime'],
            logOverride:{'ignored-bare-import':'silent'},
        });
        const js = bundle.outputFiles.find(f=>f.path.endsWith('.js'));
        const css = bundle.outputFiles.find(f=>f.path.endsWith('.css'));
        const jsGzip = gzipSync(js.contents).length, cssGzip = gzipSync(css.contents).length;
        sizes.push({variant:name, jsBytes:js.contents.length, jsGzip, cssGzip});
        if (name !== 'full') {
            assert.ok(!js.text.includes('dg__status') && !js.text.includes('Предпросмотр на данных'), name + ': analytical UI leaked');
            assert.ok(!css.text.includes('.dg__status'), name + ': legacy CSS leaked');
            assert.equal(js.text.includes('sheet1.xml'), name === 'mini+excel');
            assert.ok(cssGzip <= 4096, name + ': CSS budget exceeded');
            assert.ok(jsGzip <= (name === 'mini+excel' ? 14000 : 12000), name + ': JS budget exceeded');
        }
        if (name === 'base' || name === 'sorting') {
            assert.ok(!js.text.includes('pg__filter') && !js.text.includes('pg__resize'));
            assert.ok(!css.text.includes('.pg__filter') && !css.text.includes('.pg__resize'));
        }
        if (name === 'base') {
            assert.ok(!js.text.includes('pg__sort') && !css.text.includes('.pg__sort'));
            assert.ok(jsGzip <= 8500, 'base: JS budget exceeded');
        }
    }
    assert.ok(sizes.find(s=>s.variant==='mini').jsGzip < sizes.find(s=>s.variant==='full').jsGzip / 3);
    console.table(sizes);
    if (process.env.PACKAGE_DEST) {
        const destination=resolve(process.env.PACKAGE_DEST);
        await mkdir(destination,{recursive:true});
        await copyFile(join(tmp,packed.filename),join(destination,packed.filename));
    }
    console.log('Package OK — actual npm tarball, installed consumer, ESM, TypeScript, CSS, headless core.');
} finally { await rm(tmp,{recursive:true,force:true}); }
