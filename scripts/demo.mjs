import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const out = '.demo/';
await mkdir(out,{recursive:true});
const worker=await build({entryPoints:['demo/worker.ts'],bundle:true,format:'iife',minify:true,write:false});
const modularWorker=await build({entryPoints:['demo/modularWorker.ts'],bundle:true,format:'iife',minify:true,write:false});
await build({entryPoints:['demo/main.tsx'],bundle:true,format:'iife',minify:true,legalComments:'inline',
    outfile:out+'app.js',define:{DEMO_WORKER:JSON.stringify(worker.outputFiles[0].text),DEMO_MODULAR_WORKER:JSON.stringify(modularWorker.outputFiles[0].text),'process.env.NODE_ENV':'"production"'}});
const js = await readFile(out+'app.js','utf8'), css = await readFile(out+'app.css','utf8');
const html = '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>PainlessGrid · Каталог</title><style>'+css+'</style></head><body><main id="root"></main><script>'+js.replaceAll('</script','<\\/script')+'</script></body></html>';
const notice = await readFile('THIRD_PARTY_NOTICES.md', 'utf8');
await writeFile(out+'index.html', html + '\n<!--\n' + notice + '\n-->');
if (!process.argv.includes('--build')) {
    createServer(async(request,response) => {
        const schemaPath=request.url?.split('?')[0];
        if(schemaPath==='/dynamic-schema.json'||schemaPath==='/modular-schema.json') {
            try {
                const schema=await readFile('demo'+schemaPath,'utf8');
                response.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
                response.end(schema);
            } catch {
                response.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});response.end('Схема недоступна');
            }
            return;
        }
        response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}); response.end(html);
    })
        .listen(4187,'127.0.0.1',() => console.log('http://127.0.0.1:4187'));
}
