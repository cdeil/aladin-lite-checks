import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { webkit } from 'playwright-core';
import { PNG } from 'pngjs';
import { pageTemplate } from '../capture/viewer.mjs';

const [scratchArgument, outputArgument] = process.argv.slice(2);
assert(scratchArgument && outputArgument, 'Usage: node check.mjs <scratch> <output>');
const scratch = resolve(scratchArgument), output = resolve(outputArgument);
const bundles = {before:'before',after:'after',develop:'candidate'};
const revisions = {};
for (const [v, folder] of Object.entries(bundles)) {
  revisions[v] = (await readFile(join(scratch,folder,'revision'),'utf8')).trim();
  assert.match(revisions[v], /^[0-9a-f]{40}$/);
}
const width = 960, height = 540, tileWidth = 64;
const target = '45 -1';
const cases = [
  {id:'wide',projection:'AIT',fovDegrees:360,title:'Whole sky'},
  {id:'zoom',projection:'AIT',fovDegrees:5,title:'Zoomed control'},
];
const palette = [
  [91,190,224], [125,146,238], [177,124,236], [233,117,166],
  [252,171,89], [73,180,158], [227,97,103], [245,206,97],
  [71,116,202], [47,156,184], [144,187,86], [196,117,107],
];
const tiles = palette.map(rgb=>{
  const image = new PNG({width:tileWidth, height:tileWidth});
  for (let i=0; i<image.data.length; i+=4) image.data.set([...rgb,255],i);
  return PNG.sync.write(image,{colorType:2});
});
const properties = `creator_did = ivo://example.test/tile-fallback
obs_title = Synthetic HEALPix cells
hips_version = 1.4
hips_order = 8
hips_order_min = 0
hips_tile_width = ${tileWidth}
hips_tile_format = png
hips_frame = equatorial
`;
const tilePath = /^\/hips\/cells\/Norder([0-8])\/Dir\d+\/Npix(\d+)\.png$/;
const server = createServer(async (req,res)=>{
  const path = new URL(req.url,'http://127.0.0.1').pathname;
  const page = path.match(/^\/(before|after|candidate)\/(wide|zoom)$/);
  if (page) {
    const {projection,fovDegrees} = cases.find(({id})=>id===page[2]);
    return res.writeHead(200,{'Content-Type':'text/html'}).end(
      pageTemplate(page[1],'cells',{projection,fov:fovDegrees,target}));
  }
  const bundle = path.match(/^\/(before|after|candidate)\/aladin\.js$/);
  if (bundle) {
    const js = await readFile(join(scratch,bundle[1],'dist','aladin.js'));
    return res.writeHead(200,{'Content-Type':'text/javascript'}).end(js);
  }
  if (path==='/hips/cells/properties') return res.writeHead(200,{'Content-Type':'text/plain'}).end(properties);
  const tile = path.match(tilePath);
  if (tile) {
    const cell = Math.floor(Number(tile[2]) / 4 ** Number(tile[1]));
    if (cell < 12) return res.writeHead(200,{'Content-Type':'image/png'}).end(tiles[cell]);
  }
  // In particular, Norder3/Allsky.png is deliberately unavailable.
  return res.writeHead(404).end();
});

function analyze(image) {
  const im = PNG.sync.read(image);
  assert.equal(im.width,width);
  assert.equal(im.height,height);
  const counts = Array(palette.length).fill(0);
  for (let i=0; i<im.data.length; i+=4) {
    const match = palette.findIndex(rgb=>rgb.every((v,c)=>Math.abs(im.data[i+c]-v)<=6));
    if(match>=0) counts[match]++;
  }
  const center = 4*((height>>1)*width+(width>>1));
  const filled = counts.reduce((x,y)=>x+y,0);
  return {
    centerPixel:[...im.data.subarray(center,center+3)],
    filledPercent:Number((100*filled/(width*height)).toFixed(2)),
    cellsSeen:counts.filter(n=>n>10).length,
  };
}

let browser;
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await webkit.launch({headless:true});
  const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    return url.origin===origin||url.protocol==='data:'||url.protocol==='blob:'?route.continue():route.abort();
  });
  const errors = [];
  for (const item of cases) {
    await mkdir(join(output,item.id),{recursive:true});
    for (const [v,bundle] of Object.entries(bundles)) {
      const page = await context.newPage();
      const responses = new Set();
      let allskyLoaded=0,allskyRequests=0;
      page.on('pageerror',error=>errors.push(error.message));
      page.on('request',request=>{
        if (new URL(request.url()).pathname.includes('/Allsky.')) allskyRequests++;
      });
      page.on('response',response=>{
        const path = new URL(response.url()).pathname;
        if (response.ok() && path.includes('/Allsky.')) allskyLoaded++;
        if (response.ok() && tilePath.test(path)) responses.add(path);
      });
      await page.goto(origin+'/'+bundle+'/'+item.id);
      await page.waitForFunction(()=>typeof window.viewer?.getBaseImageLayer === 'function' && window.viewer.getBaseImageLayer());
      await page.waitForLoadState('networkidle');
      const info = await page.evaluate(async () => {
        for(let i=0;i<30;i++) await new Promise(resolve=>requestAnimationFrame(resolve));
        const projection = window.viewer.getProjectionName();
        const fov = window.viewer.getFov()[0];
        const point = Array.from(window.viewer.getRaDec());
        const value = window.viewer.getBaseImageLayer().readPixel();
        return {projection,fov,point,probe:value==null?null:Array.from(value)};
      });
      const image = item.id+'/'+v+'.png';
      const png = await page.screenshot();
      await writeFile(join(output,image),png);
      const tilesLoaded = responses.size;
      const baseTilesLoaded = [...responses].filter(path=>path.includes('/Norder0/')).length;
      const metrics = analyze(png);
      console.log(item.id,v,JSON.stringify({info,metrics,tilesLoaded,baseTilesLoaded,allskyLoaded,allskyRequests}));
      item[v] = {image,tilesLoaded,baseTilesLoaded,allskyLoaded,allskyRequests,probe:info.probe,...metrics};
      assert.equal(info.projection,item.projection);
      assert(Math.abs(info.fov-item.fovDegrees) < 0.001);
      assert(Math.abs(info.point[0]-45)<0.001 && Math.abs(info.point[1]+1)<0.001);
      assert(allskyRequests>0);
      assert.equal(allskyLoaded,0);
      assert(tilesLoaded>0);
      const wide = item.id === 'wide';
      if (wide) assert.equal(baseTilesLoaded,12);
      assert.deepEqual(info.probe,[...palette[8],255]);
      if (wide && v !== 'after') {
        assert.equal(metrics.cellsSeen,0);
        assert.notDeepEqual(metrics.centerPixel,palette[8]);
      } else {
        assert.equal(metrics.cellsSeen,wide ? 12 : 4);
        assert(metrics.filledPercent > (wide ? 68 : 98));
        assert.deepEqual(metrics.centerPixel,palette[8]);
      }
      await page.close();
    }
  }
  assert.deepEqual(errors,[]);
  const manifest = {browser:{engine:'WebKit',version:browser.version(),cssViewport:[width,height],devicePixelRatio:1},
    revisions,tileWidth,palette,target,cases};
  await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
} finally {
  await browser?.close();
  server.close();
}
