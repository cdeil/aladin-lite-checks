import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { webkit } from 'playwright-core';

export async function cubeViewer({scratch,variants,properties,slabs,target,fov,width,height,hideSpectrum=false}) {
  const files = new Map([['/sky/properties',['text/plain',properties]]]);
  for (const [path,bytes] of slabs) files.set(path,['application/fits',bytes]);
  const revisions = {};
  for (const v of variants) {
    const build = join(scratch,v);
    revisions[v] = (await readFile(join(build,'revision'),'utf8')).trim();
    assert.match(revisions[v], /^[0-9a-f]{40}$/);
    const js = await readFile(join(build,'dist','aladin.js'));
    const app = `<!DOCTYPE html><meta charset="UTF-8">
<style>html,body,#field{margin:0;width:100%;height:100%;background:black}
${hideSpectrum ? '.aladin-spectra-displayer{display:none!important}' : ''}</style>
<div id="field"></div>
<script type="module">
import A from '/${v}/aladin.js';
await A.init;
window.aladin = A.aladin('#field', {
  survey:location.origin + '/sky', target:'${target}', cooFrame:'ICRS', fov:${fov},
  hipsList:[], samp:false, log:false, showZoomControl:false, showSettingsControl:false,
  showFrame:false, showStatusBar:false, showShareControl:false, showReticle:false,
  showCooLocation:false, showLayersControl:false, showSimbadPointerControl:false,
  showFullscreenControl:false, showProjectionControl:false, showCooGridControl:false
});
</script>`;
    files.set('/'+v,['text/html',app]);
    files.set('/'+v+'/aladin.js',['text/javascript',js]);
  }
  const server = createServer((req,res)=>{
    const path = new URL(req.url,'http://127.0.0.1').pathname;
    const file = files.get(path);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':file[0]}).end(file[1]);
  });
  const errors = [];
  let browser;
  async function close() {
    await browser?.close();
    server.close();
  }
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await webkit.launch({headless:true});
    const info = {engine:'WebKit',version:browser.version(),cssViewport:[width,height],devicePixelRatio:1};
    async function open(variant,init) {
      const loaded = new Set();
      const page = await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        return url.origin===origin||url.protocol==='data:'||url.protocol==='blob:'?route.continue():route.abort();
      });
      page.on('pageerror',error=>errors.push(error.message));
      page.on('response',response=>{
        const path = new URL(response.url()).pathname;
        if (response.ok() && slabs.has(path)) loaded.add(path);
      });
      if (init) await page.addInitScript(init);
      await page.goto(origin+'/'+variant);
      await page.waitForFunction(()=>window.aladin?.getBaseImageLayer()?.added, null, {timeout:8000});
      return {page,loaded};
    }
    return {open,close,errors,revisions,info};
  } catch (error) {
    await close();
    throw error;
  }
}
