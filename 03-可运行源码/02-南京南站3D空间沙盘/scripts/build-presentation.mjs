/** Inline the current Vite build without changing any existing standalone delivery. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dist=resolve(root,'dist');
let html=await readFile(resolve(dist,'app.html'),'utf8');
const css=html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/);
const js=html.match(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/);
if(!css||!js)throw new Error('Vite assets were not found; run npx tsc -b && npx vite build first.');
const stylesheet=await readFile(resolve(dist,css[1].replace(/^\.\//,'')),'utf8');
html=html.replace(css[0],()=>`<style>${stylesheet}</style>`);
let code=(await readFile(resolve(dist,js[1].replace(/^\.\//,'')),'utf8')).replaceAll('</script','<\\/script');
for(const [asset,mime] of [['sppm-seal.webp','image/webp'],['nanyong-mark.svg','image/svg+xml']]){
 const data=`data:${mime};base64,${(await readFile(resolve(root,'public',asset))).toString('base64')}`;
 code=code.replaceAll(`./${asset}`,data);html=html.replaceAll(`./${asset}`,data);
}
const data={};for(const name of ['scenarios','departments','facts'])data[name]=JSON.parse(await readFile(resolve(root,'public/data',`${name}.json`),'utf8'));
html=html.replace(js[0],()=>`<script>window.__STATION_DATA__=${JSON.stringify(data).replaceAll('</script','<\\/script')};</script><script type="module">${code}</script>`);
const out=resolve(root,'artifacts/presentation');await mkdir(out,{recursive:true});await writeFile(resolve(out,'app.html'),html);
console.log(`Presentation payload: ${resolve(out,'app.html')} (${(Buffer.byteLength(html)/1024/1024).toFixed(2)} MiB)`);
