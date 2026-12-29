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
        import { Grid, resolveModules } from '${pkg.name}/base';
        import { MiniModules } from '${pkg.name}/presets/mini';
        import { ExcelModule } from '${pkg.name}/excel';
        assert.equal(typeof Grid, 'function');
        assert.deepEqual(MiniModules.map(m=>m.id), ['sorting','filtering','resizing','status']);
        assert.equal(ExcelModule.id, 'excel');
        assert.equal((await import('${pkg.name}/context-menu')).ContextMenuModule.id,'context-menu');
        assert.equal((await import('${pkg.name}/settings')).SettingsModule.id,'settings');
        const advanced=await import('${pkg.name}/advanced-filtering');
        assert.equal(advanced.AdvancedFilteringModule.id,'advanced-filtering');
        assert.equal(advanced.filterAdvancedRows([1,2],[{id:'a',getValue:r=>r}],{version:1,search:'',filters:[{columnId:'a',mode:'and',clauses:[{type:'number',operator:'gt',value:'1'}]}]}).length,1);
        const formatting = await import('${pkg.name}/formatting');
        assert.equal(formatting.FormattingModule.id,'formatting');
        const formula=await import('${pkg.name}/formulas');
        assert.equal(formula.FormulaModule.id,'formulas');
        const dataSource=await import('${pkg.name}/data-source');
        const remote=dataSource.createDataSourceModule({source:async()=>({rows:[],total:0})});
        assert.equal(remote.id,'data-source');
        assert.equal(typeof (await import('${pkg.name}/core')).buildDataSourceQuery,'function');
        assert.equal(resolveModules([remote]).length,1);
        assert.throws(()=>resolveModules([remote,{id:'editing'}]),/conflicts/);
        const worker=await import('${pkg.name}/worker');
        assert.equal(typeof worker.useWorkerModule,'function');
        assert.equal(typeof worker.createWorkerDataSource,'function');
        const runtime=await import('${pkg.name}/worker-runtime');
        assert.equal(typeof runtime.installWorkerRuntime,'function');
        const responses=[];
        const handle=runtime.createWorkerMessageHandler(message=>responses.push(message));
        handle({kind:'init',rows:[{id:1,value:0},{id:2,value:-1}],columns:[{id:'v',field:'value'}]});
        handle({kind:'query',id:1,query:{offset:0,limit:1,sort:[{columnId:'v',direction:'asc'}],quickFilters:[],advancedFilters:null}});
        assert.deepEqual(responses,[{kind:'ready'},{kind:'result',id:1,page:{rows:[{id:2,value:-1}],total:2}}]);
        assert.equal(typeof (await import('${pkg.name}/worker-client')).createWorkerDataSource,'function');
        assert.equal(typeof (await import('${pkg.name}/core')).createWorkerPageReader,'function');
        const tree=await import('${pkg.name}/tree-data');
        assert.equal(tree.createTreeDataModule({getParentId:r=>r.parent}).id,'tree-data');
        const {buildTreeIndex}=await import('${pkg.name}/core');
        assert.equal(buildTreeIndex([{id:1}],r=>r.id,()=>null).roots[0],1);
        const rowLayout=await import('${pkg.name}/row-layout');
        assert.equal(rowLayout.RowLayoutModule.id,'row-layout');
        assert.throws(()=>resolveModules([rowLayout.RowLayoutModule]),/requires a UI host/);
        assert.equal(resolveModules([rowLayout.createRowLayoutModule({headless:true})]).length,1);
        const presets=await import('${pkg.name}/presets');
        assert.equal(presets.PresetModule.id,'presets');
        assert.throws(()=>resolveModules([presets.PresetModule]),/requires a UI host/);
        assert.equal(resolveModules([presets.createPresetModule({headless:true})]).length,1);
        assert.equal(presets.readPresetCatalog({version:1,defaultId:null,presets:[]}).presets.length,0);
        const chart=await import('${pkg.name}/charts');
        assert.equal(chart.ChartModule.id,'charts');
        assert.throws(()=>resolveModules([chart.ChartModule]),/requires a UI host/);
        assert.equal(typeof chart.buildMatrixChart,'function');
        const pivot=await import('${pkg.name}/pivot');
        assert.equal(pivot.PivotModule.id,'pivot');
        assert.throws(()=>resolveModules([pivot.PivotModule]),/requires a UI host/);
        assert.equal(typeof pivot.buildModularPivot,'function');
        assert.throws(()=>resolveModules([formula.FormulaModule]),/requires a UI host/);
        assert.equal(resolveModules([formula.createFormulaModule({headless:true})]).length,1);
        const editing=await import('${pkg.name}/editing');
        assert.equal(editing.EditingModule.id,'editing');
        assert.equal(resolveModules([editing.EditingModule]).length,1);
        const analytics=await import('${pkg.name}/analytics');
        assert.equal(analytics.AnalyticsModule.id,'analytics');
        const settings=await import('${pkg.name}/settings');
        const menu=(await import('${pkg.name}/context-menu')).ContextMenuModule;
        assert.throws(()=>resolveModules([analytics.AnalyticsModule]),/requires a UI host/);
        assert.throws(()=>resolveModules([formatting.FormattingModule,menu]),/requires a UI host/);
        assert.equal(resolveModules([analytics.AnalyticsModule,menu]).length,2);
        assert.equal(resolveModules([analytics.AnalyticsModule,settings.SettingsHostModule]).length,2);
        assert.equal(resolveModules([formatting.createFormattingModule({headless:true})]).length,1);
        assert.equal(resolveModules([analytics.createAnalyticsModule({headless:true})]).length,1);
        assert.throws(()=>resolveModules([settings.createSettingsHostModule({showButton:false})]),/requires a UI host/);
        assert.equal(resolveModules([settings.createSettingsHostModule({showButton:false}),menu]).length,2);
        assert.throws(()=>resolveModules([settings.SettingsModule,settings.SettingsHostModule]),/duplicate/);
        assert.equal(settings.SettingsHostModule.configureTable,undefined);
        assert.equal(analytics.readAnalyticsState({version:1,showTotals:true}).showTotals,true);
        assert.deepEqual(formatting.readFormattingState({version:1,columns:[{columnId:'a',format:'rubles'}]}).columns,[{columnId:'a',format:'rubles'}]);
        const layout = await import('${pkg.name}/column-layout');
        assert.equal(layout.ColumnLayoutModule.id, 'column-layout');
        const col={id:'a',header:'A',width:100,renderCell:()=>0};
        const initial={version:1,order:[],overrides:[]};
        let changed;
        const controlledLayout=layout.createColumnLayoutModule({state:initial,onChange:next=>changed=next});
        const context={columns:[col],sourceColumns:[col],getState:f=>f,updateState:()=>assert.fail('controlled state mutated')};
        controlledLayout.resizeColumn(context,'a',150);
        assert.equal(changed.overrides[0].width,150);
        assert.equal(controlledLayout.layoutColumns(context)[0].width,100);
        assert.equal(layout.createColumnLayoutModule({state:changed}).layoutColumns(context)[0].width,150);
        const interactionModules = await Promise.all(['row-selection','range-selection','keyboard','clipboard'].map(id=>import('${pkg.name}/'+id)));
        assert.deepEqual(interactionModules.map((m,i)=>m[['RowSelectionModule','RangeSelectionModule','KeyboardModule','ClipboardModule'][i]].id),
            ['row-selection','range-selection','keyboard','clipboard']);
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
        import { RowSelectionModule, createRowSelectionModule } from '${pkg.name}/row-selection';
        import { RangeSelectionModule } from '${pkg.name}/range-selection';
        import { KeyboardModule } from '${pkg.name}/keyboard';
        import { ClipboardModule, createClipboardModule } from '${pkg.name}/clipboard';
        import '${pkg.name}/row-selection.css';
        import '${pkg.name}/range-selection.css';
        import '${pkg.name}/keyboard.css';
        import '${pkg.name}/clipboard.css';
        import { ColumnLayoutModule, createColumnLayoutModule } from '${pkg.name}/column-layout';
        import '${pkg.name}/column-layout.css';
        import { ContextMenuModule } from '${pkg.name}/context-menu';
        import { SettingsModule, createSettingsModule } from '${pkg.name}/settings';
        import '${pkg.name}/context-menu.css';
        import '${pkg.name}/settings.css';
        import { createAdvancedFilteringModule } from '${pkg.name}/advanced-filtering';
        import '${pkg.name}/advanced-filtering.css';
        import {createFormattingModule} from '${pkg.name}/formatting';
        import {createFormulaModule,FormulaModule,useFormulaModule} from '${pkg.name}/formulas';
        import '${pkg.name}/formulas.css';
        import {PresetModule,createPresetModule,type PresetApi} from '${pkg.name}/presets';
        import '${pkg.name}/presets.css';
        const presetApi:{current:PresetApi|null}={current:null};
        const presetModule=createPresetModule({apiRef:presetApi,storageKey:'presets'});
        void PresetModule;
        import {ChartModule,createChartModule} from '${pkg.name}/charts';
        import '${pkg.name}/charts.css';
        const chartModule=createChartModule({initialState:{source:'filtered',valueIds:['price']}});
        void ChartModule;
        import {PivotModule,createPivotModule,buildModularPivot,emptyPivot} from '${pkg.name}/pivot';
        import '${pkg.name}/pivot.css';
        const pivotModule=createPivotModule({initialState: {row:'id',column:'price',value:'price'}});
        void buildModularPivot; void emptyPivot; void PivotModule;
        const remoteHook=()=>useFormulaModule({headless:true,schemaSource:async()=>({version:1,columns:[]})});
        void remoteHook;
        import {createEditingModule,EditingModule} from '${pkg.name}/editing';
        import '${pkg.name}/editing.css';
        import {createAnalyticsModule} from '${pkg.name}/analytics';
        import '${pkg.name}/analytics.css';
        import '${pkg.name}/formatting.css';
        type Row={ id:string; price:number };
        const columns: GridColumn<Row>[] = [
            {id:'price',header:'Цена',width:120,getValue:r=>r.price,renderCell:({row})=>row.price,aggregate:'avg'}
        ];
        const miniColumns: MiniColumn<Row>[] = [{id:'price',header:'Цена',width:120,getValue:r=>r.price,editable:true,setValue:(r,v)=>({...r,price:Number(v)})}];
        const custom: GridModule<Row>={id:'custom',renderStatus:({rows})=>rows.length};
        import {createTreeDataModule} from '${pkg.name}/tree-data';
        import '${pkg.name}/tree-data.css';
        const treeModule=createTreeDataModule<Row>({getParentId:()=>null});
        export const treeGrid=<Grid rows={[]} columns={miniColumns} getRowId={r=>r.id} modules={[...MiniModules,treeModule]}/>;
        import {createRowLayoutModule,RowLayoutModule} from '${pkg.name}/row-layout';
        import '${pkg.name}/row-layout.css';
        import {createDataSourceModule} from '${pkg.name}/data-source';
        import '${pkg.name}/data-source.css';
        const sourceModule=createDataSourceModule<Row>({source:async(q,signal)=>({rows:signal.aborted?[]:[{id:String(q.offset),price:0}],total:1})});
        export const serverGrid=<Grid rows={[]} columns={miniColumns} getRowId={r=>r.id} modules={[...MiniModules,sourceModule]}/>;
        import {useWorkerModule, type WorkerColumn} from '${pkg.name}/worker';
        import '${pkg.name}/worker.css';
        const workerColumns:WorkerColumn<Row>[]=[{id:'price',field:'price'}];
        export function WorkerExample(){const module=useWorkerModule({rows:[] as Row[],columns:workerColumns,createWorker:()=>new Worker('worker.js')});return <Grid rows={[]} columns={miniColumns} getRowId={r=>r.id} modules={[...MiniModules,module]}/>;}
        const rowLayoutModule=createRowLayoutModule<Row>({headless:true,initialState:{pins:[{id:'a',side:'top'}]}});
        const testRowLayout:GridModule<Row>=RowLayoutModule;
        void testRowLayout;
        const controlled=createRowSelectionModule({selectedIds:new Set(["a"]),onSelectedIdsChange: ids=>console.log(ids.size)});
        export const app=<><Grid rows={[]} columns={miniColumns} getRowId={r=>r.id} modules={[controlled,rowLayoutModule,createFormulaModule({headless:true,initialState:{version:1,columns:[{id:'double',label:'Double',expression:'[price]*2'}]}}),createEditingModule<Row>({onRowsChange: rows=>console.log(rows.length)}),createClipboardModule({includeHeaders:true}),createColumnLayoutModule({storageKey:"test"})]}/><Grid rows={[{id:'a',price:7}]} columns={miniColumns} getRowId={r=>r.id} modules={[...MiniModules,ExcelModule,EditingModule,FormulaModule,pivotModule,chartModule,presetModule,custom,RowSelectionModule,RangeSelectionModule,KeyboardModule,ClipboardModule,ColumnLayoutModule,ContextMenuModule,createSettingsModule({storageKey:"table"}),createAdvancedFilteringModule({storageKey:"filters"}),createFormattingModule({storageKey:"format"}),createAnalyticsModule({storageKey:"analytics"})]}/><DataGrid rows={[{id:'a',price:7}]} columns={columns} getRowId={r=>r.id}/><PainlessGrid rows={[]} columns={columns} getRowId={r=>r.id}/></>;
    `);
    execFileSync(process.execPath,[require.resolve('typescript/bin/tsc'),'--strict','--noEmit','--target','ES2022','--module','NodeNext','--jsx','react-jsx','--noUncheckedSideEffectImports','--exactOptionalPropertyTypes',file],{stdio:'inherit'});
    const browser=await build({entryPoints:[file],outdir:consumer,bundle:true,write:false,jsx:'automatic'});
    assert.ok(browser.outputFiles.some(f=>f.path.endsWith('.css')&&f.text.includes('.dg__status')));
    const core=await build({stdin:{contents:`export * from "${pkg.name}/core";`,resolveDir:consumer},bundle:true,write:false,platform:'neutral',format:'esm',metafile:true});
    assert.ok(Object.keys(core.metafile.inputs).every(path=>!/(?:^|\/)node_modules\/(?:react|react-dom|scheduler)(?:\/|$)/.test(path)));
    for(const entry of ['worker-runtime','worker-client']){
        const bundle=await build({stdin:{contents:`export * from "${pkg.name}/${entry}";`,resolveDir:consumer},bundle:true,write:false,platform:'neutral',format:'esm',metafile:true});
        assert.ok(Object.keys(bundle.metafile.inputs).every(path=>!/(?:^|\/)node_modules\/(?:react|react-dom|scheduler)(?:\/|$)/.test(path)),entry+' must be React-free');
    }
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
    assert.ok(!baseGraph.includes('pg__cell-selected') && !miniGraph.includes('pg__cell-selected'));
    assert.ok(!baseGraph.includes('pg__row-checkbox') && !miniGraph.includes('pg__row-checkbox'));
    // Measure real consumer bundles including CSS, not source file or tarball size.
    // React/ReactDOM are external (same dependencies for every variant).
    const cases = [
        ['base', `import {Grid} from "${pkg.name}/base";`, 'Grid', ['base.css']],
        ['sorting', `import {Grid} from "${pkg.name}/base"; import {SortingModule} from "${pkg.name}/sorting";`, '[Grid,SortingModule]', ['base.css','sorting.css']],
        ['mini', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini";`, '[Grid,MiniModules]', ['base.css','presets/mini.css']],
        ['mini+excel', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {ExcelModule} from "${pkg.name}/excel";`, '[Grid,MiniModules,ExcelModule]', ['base.css','presets/mini.css','excel.css']],
        ['mini+interaction', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {RowSelectionModule} from "${pkg.name}/row-selection"; import {RangeSelectionModule} from "${pkg.name}/range-selection"; import {KeyboardModule} from "${pkg.name}/keyboard"; import {ClipboardModule} from "${pkg.name}/clipboard";`, '[Grid,MiniModules,RowSelectionModule,RangeSelectionModule,KeyboardModule,ClipboardModule]', ['base.css','presets/mini.css','row-selection.css','range-selection.css','keyboard.css','clipboard.css']],
        ['layout-only', `import {Grid} from "${pkg.name}/base"; import {ColumnLayoutModule} from "${pkg.name}/column-layout";`, '[Grid,ColumnLayoutModule]', ['base.css','column-layout.css']],
        ['mini+layout', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {ColumnLayoutModule} from "${pkg.name}/column-layout";`, '[Grid,MiniModules,ColumnLayoutModule]', ['base.css','presets/mini.css','column-layout.css']],
        ['row-only', `import {Grid} from "${pkg.name}/base"; import {RowSelectionModule} from "${pkg.name}/row-selection";`, '[Grid,RowSelectionModule]', ['base.css','row-selection.css']],
        ['menu-only', `import {Grid} from "${pkg.name}/base"; import {ContextMenuModule} from "${pkg.name}/context-menu";`, '[Grid,ContextMenuModule]', ['base.css','context-menu.css']],
        ['settings-host-only', `import {Grid} from "${pkg.name}/base"; import {SettingsHostModule} from "${pkg.name}/settings";`, '[Grid,SettingsHostModule]', ['base.css','settings.css']],
        ['settings-only', `import {Grid} from "${pkg.name}/base"; import {SettingsModule} from "${pkg.name}/settings";`, '[Grid,SettingsModule]', ['base.css','settings.css']],
        ['mini+surfaces', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {ContextMenuModule} from "${pkg.name}/context-menu"; import {SettingsModule} from "${pkg.name}/settings";`, '[Grid,MiniModules,ContextMenuModule,SettingsModule]', ['base.css','presets/mini.css','context-menu.css','settings.css']],
        ['advanced-only', `import {Grid} from "${pkg.name}/base"; import {AdvancedFilteringModule} from "${pkg.name}/advanced-filtering";`, '[Grid,AdvancedFilteringModule]', ['base.css','advanced-filtering.css']],
        ['mini+advanced', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {AdvancedFilteringModule} from "${pkg.name}/advanced-filtering";`, '[Grid,MiniModules,AdvancedFilteringModule]', ['base.css','presets/mini.css','advanced-filtering.css']],
        ['formatting-only', `import {Grid} from "${pkg.name}/base"; import {FormattingModule} from "${pkg.name}/formatting";`, '[Grid,FormattingModule]', ['base.css','formatting.css']],
        ['mini+formatting', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {FormattingModule} from "${pkg.name}/formatting";`, '[Grid,MiniModules,FormattingModule]', ['base.css','presets/mini.css','formatting.css']],
        ['analytics-only', `import {Grid} from "${pkg.name}/base"; import {AnalyticsModule} from "${pkg.name}/analytics";`, '[Grid,AnalyticsModule]', ['base.css','analytics.css']],
        ['mini+analytics', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {AnalyticsModule} from "${pkg.name}/analytics";`, '[Grid,MiniModules,AnalyticsModule]', ['base.css','presets/mini.css','analytics.css']],
        ['editing-only', `import {Grid} from "${pkg.name}/base"; import {EditingModule} from "${pkg.name}/editing";`, '[Grid,EditingModule]', ['base.css','editing.css']],
        ['mini+editing', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {EditingModule} from "${pkg.name}/editing";`, '[Grid,MiniModules,EditingModule]', ['base.css','presets/mini.css','editing.css']],
        ['formulas-only', `import {Grid} from "${pkg.name}/base"; import {FormulaModule} from "${pkg.name}/formulas";`, '[Grid,FormulaModule]', ['base.css','formulas.css']],
        ['mini+formulas', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {FormulaModule} from "${pkg.name}/formulas";`, '[Grid,MiniModules,FormulaModule]', ['base.css','presets/mini.css','formulas.css']],
        ['source-only', `import {Grid} from "${pkg.name}/base"; import {createDataSourceModule} from "${pkg.name}/data-source";`, '[Grid,createDataSourceModule]', ['base.css','data-source.css']],
        ['mini+source', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {createDataSourceModule} from "${pkg.name}/data-source";`, '[Grid,MiniModules,createDataSourceModule]', ['base.css','presets/mini.css','data-source.css']],
        ['worker-only', `import {Grid} from "${pkg.name}/base"; import {useWorkerModule} from "${pkg.name}/worker";`, '[Grid,useWorkerModule]', ['base.css','worker.css']],
        ['mini+worker', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {useWorkerModule} from "${pkg.name}/worker";`, '[Grid,MiniModules,useWorkerModule]', ['base.css','presets/mini.css','worker.css']],
        ['tree-only', `import {Grid} from "${pkg.name}/base"; import {createTreeDataModule} from "${pkg.name}/tree-data";`, '[Grid,createTreeDataModule]', ['base.css','tree-data.css']],
        ['mini+tree', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {createTreeDataModule} from "${pkg.name}/tree-data";`, '[Grid,MiniModules,createTreeDataModule]', ['base.css','presets/mini.css','tree-data.css']],
        ['row-layout-only', `import {Grid} from "${pkg.name}/base"; import {RowLayoutModule} from "${pkg.name}/row-layout";`, '[Grid,RowLayoutModule]', ['base.css','row-layout.css']],
        ['presets-only', `import {Grid} from "${pkg.name}/base"; import {PresetModule} from "${pkg.name}/presets"; import {SettingsHostModule} from "${pkg.name}/settings";`, '[Grid,PresetModule,SettingsHostModule]', ['base.css','presets.css','settings.css']],
        ['mini+presets', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {PresetModule} from "${pkg.name}/presets"; import {SettingsHostModule} from "${pkg.name}/settings";`, '[Grid,MiniModules,PresetModule,SettingsHostModule]', ['base.css','presets/mini.css','presets.css','settings.css']],
        ['charts-only', `import {Grid} from "${pkg.name}/base"; import {ChartModule} from "${pkg.name}/charts"; import {SettingsHostModule} from "${pkg.name}/settings";`, '[Grid,ChartModule,SettingsHostModule]', ['base.css','charts.css','settings.css']],
        ['mini+charts', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {ChartModule} from "${pkg.name}/charts"; import {SettingsHostModule} from "${pkg.name}/settings";`, '[Grid,MiniModules,ChartModule,SettingsHostModule]', ['base.css','presets/mini.css','charts.css','settings.css']],
        ['pivot-only', `import {Grid} from "${pkg.name}/base"; import {PivotModule} from "${pkg.name}/pivot";`, '[Grid,PivotModule]', ['base.css','pivot.css']],
        ['mini+pivot', `import {Grid} from "${pkg.name}/base"; import {MiniModules} from "${pkg.name}/presets/mini"; import {PivotModule} from "${pkg.name}/pivot";`, '[Grid,MiniModules,PivotModule]', ['base.css','presets/mini.css','pivot.css']],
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
            assert.ok(!js.text.includes('dg__status') && (['formulas-only','mini+formulas'].includes(name)||!js.text.includes('Предпросмотр на данных')), name + ': analytical UI leaked');
            assert.ok(!css.text.includes('.dg__status'), name + ': legacy CSS leaked');
            assert.equal(js.text.includes('sheet1.xml'), ['mini+excel','pivot-only','mini+pivot'].includes(name));
            assert.ok(cssGzip <= 4096, name + ': CSS budget exceeded');
            assert.ok(jsGzip <= (name === 'mini' ? 12100 : name === 'mini+excel' ? 14100 : name === 'mini+tree' ? 16000 : name === 'tree-only' ? 13000 : name === 'mini+worker' ? 17000 : name === 'worker-only' ? 14000 : name === 'mini+source' ? 15000 : name === 'row-layout-only' ? 14000 : name === 'mini+presets' ? 22000 : name === 'presets-only' ? 18000 : name === 'mini+charts' ? 20000 : name === 'charts-only' ? 16000 : name === 'mini+pivot' ? 19000 : name === 'pivot-only' ? 16000 : name === 'mini+formulas' ? 22000 : name === 'formulas-only' ? 18000 : name === 'mini+editing' ? 19000 : name === 'editing-only' ? 16000 : name === 'mini+analytics' ? 19000 : name === 'analytics-only' ? 16000 : name === 'mini+advanced' ? 20000 : name === 'mini+formatting' ? 18000 : name === 'formatting-only' ? 15000 : name === 'mini+interaction' || name === 'mini+layout' || name === 'mini+surfaces' ? 18000 : name === 'advanced-only' ? 16000 : name === 'mini+excel' || name === 'layout-only' || name === 'settings-only' || name === 'settings-host-only' || name === 'menu-only' ? 14000 : 12000), name + ': JS budget exceeded ('+jsGzip+')');
        }
        if(!['source-only','mini+source','worker-only','mini+worker'].includes(name))assert.ok(!js.text.includes('pg__source-pager')&&!css.text.includes('.pg__source-pager'),name+': source module leaked');
        assert.ok(!js.text.includes('Worker не инициализирован.'),name+': worker runtime leaked into UI bundle');
        if(!['worker-only','mini+worker'].includes(name))assert.ok(!js.text.includes('Превышено время ожидания Worker.'),name+': worker client leaked');
        if(!['tree-only','mini+tree'].includes(name))assert.ok(!js.text.includes('pg__tree-status')&&!css.text.includes('.pg__tree-status'),name+': tree module leaked');
        if(name!=='row-layout-only')assert.ok(!js.text.includes('pg__row-layout-panel')&&!css.text.includes('.pg__row-layout-panel'),name+': row layout leaked');
        if (!['presets-only','mini+presets'].includes(name)) assert.ok(!js.text.includes('pg__preset-panel')&&!css.text.includes('.pg__preset-panel'),name+': presets leaked');
        if (!['charts-only','mini+charts'].includes(name)) assert.ok(!js.text.includes('pg__chart-panel')&&!css.text.includes('.pg__chart-panel'),name+': charts leaked');
        if (!['pivot-only','mini+pivot'].includes(name)) assert.ok(!js.text.includes('pg__pivot-panel')&&!css.text.includes('.pg__pivot-panel'),name+': pivot leaked');
        if (!['formulas-only','mini+formulas','full'].includes(name)) assert.ok(!js.text.includes('pg__formula-panel')&&!css.text.includes('.pg__formula-panel'),name+': formulas leaked');
        if (!['editing-only','mini+editing'].includes(name)) assert.ok(!js.text.includes('pg__edit-input')&&!css.text.includes('.pg__edit-input'),name+': editing leaked');
        if (!['analytics-only','mini+analytics'].includes(name)) assert.ok(!js.text.includes('pg__analytics-group')&&!css.text.includes('.pg__analytics-group'),name+': analytics leaked');
        if (!['formatting-only','mini+formatting'].includes(name)) assert.ok(!js.text.includes('pg__format-panel')&&!css.text.includes('.pg__format-panel'),name+': formatting leaked');
        if (!['advanced-only','mini+advanced'].includes(name)) assert.ok(!js.text.includes('pg__af-dialog')&&!css.text.includes('.pg__af-dialog'),name+': advanced filtering leaked');
        if (!['menu-only','mini+surfaces','full'].includes(name)) assert.ok(!js.text.includes('pg__context-menu')&&!css.text.includes('.pg__context-menu'),name+': menu leaked');
        if(name==='settings-host-only')assert.ok(!js.text.includes('Высота строки'),name+': table settings leaked');
        if (!['settings-host-only','settings-only','mini+surfaces','charts-only','mini+charts','presets-only','mini+presets','full'].includes(name)) assert.ok(!js.text.includes('pg__settings-dialog')&&!css.text.includes('.pg__settings-dialog'),name+': settings leaked');
        if (name !== 'mini+layout' && name !== 'layout-only' && name !== 'full') assert.ok(!js.text.includes('pg__columns-panel') && !css.text.includes('.pg__columns-panel'), name+': column layout UI leaked');
        if (['base','sorting','mini','mini+excel','row-only','mini+layout','layout-only'].includes(name)) {
            assert.ok(!js.text.includes('pg__cell-selected') && !css.text.includes('.pg__cell-selected'), name + ': range UI leaked');
        }
        if (['base','sorting','mini','mini+excel'].includes(name)) {
            assert.ok(!js.text.includes('pg__row-checkbox') && !css.text.includes('.pg__row-checkbox'), name + ': row selector leaked');
        }
        if (name === 'base' || name === 'sorting' || name === 'layout-only') {
            assert.ok(!js.text.includes('pg__filter') && !js.text.includes('pg__resize'));
            assert.ok(!css.text.includes('.pg__filter') && !css.text.includes('.pg__resize'));
        }
        if (name === 'base' || name === 'layout-only') {
            const marker = name === 'layout-only' ? 'pg__sort-indicator' : 'pg__sort';
            assert.ok(!js.text.includes(marker) && !css.text.includes('.'+marker));
            if(name === 'base') assert.ok(jsGzip <= 8500, 'base: JS budget exceeded');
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
