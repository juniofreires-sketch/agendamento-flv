import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { publicConfig } from './deployment/public-config.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const runtime=process.env.FLV_RUNTIME_CONFIG==='1';
const config=runtime?null:publicConfig();
const out=path.join(root,'dist');
await fs.mkdir(out,{recursive:true});
for(const name of ['index.html','styles.css','arrival-report.js','logo-dia-a-dia.png','login-warehouse.png']){
  await fs.copyFile(path.join(root,'public',name),path.join(out,name));
}
if(runtime){
  const index=await fs.readFile(path.join(out,'index.html'),'utf8');
  await fs.writeFile(path.join(out,'index.html'),index.replace('</head>','  <script src="/runtime-config.js"></script>\n</head>'));
}
await fs.copyFile(path.join(root,'node_modules','jspdf','dist','jspdf.umd.min.js'),path.join(out,'jspdf.umd.min.js'));
const source=await fs.readFile(path.join(root,'public','app.js'),'utf8');
const start=source.indexOf('const api = async');
const end=source.indexOf('const state =',start);
if(start<0||end<0) throw new Error('Não foi possível localizar o adaptador de API local.');
const production=source.slice(0,start)+"import { api as productionApi } from './production-api.js';\nconst api = async (...args) => normalizeSupplierNames(await productionApi(...args));\n"+source.slice(end);
await build({
  stdin:{contents:production,resolveDir:root,sourcefile:'portal-production.js',loader:'js'},
  bundle:true,format:'esm',platform:'browser',target:'es2020',minify:true,
  outfile:path.join(out,'app.js'),
  define:{
    __SUPABASE_URL__:runtime?'globalThis.__FLV_CONFIG__.supabaseUrl':JSON.stringify(config.supabaseUrl),
    __SUPABASE_PUBLISHABLE_KEY__:runtime?'globalThis.__FLV_CONFIG__.supabasePublishableKey':JSON.stringify(config.supabasePublishableKey)
  }
});
console.log('Portal de produção gerado em dist/');
