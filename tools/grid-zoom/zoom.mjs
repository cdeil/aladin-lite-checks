import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import { readFile } from 'node:fs/promises';

// Two ES module bundles built from upstream. No real survey or remote requests.
const [, , before, after, output = 'grid-zoom.png'] = process.argv;
const origin = 'http://127.0.0.1:5173';
const bundles = { '/before.js': await readFile(before), '/after.js': await readFile(after) };
const fovs = [1.40, 1.35], width = 640, height = 320;
const properties = `creator_did = ivo://example.test/blank
obs_title = Synthetic
hips_version = 1.4
hips_order = 3
hips_order_min = 3
hips_tile_width = 64
hips_tile_format = png
hips_frame = equatorial
`;
function blank(w, h) {
    const png = new PNG({ width: w, height: h });
    for (let i = 0; i < png.data.length; i += 4) png.data.set([16,35,53,255], i);
    return PNG.sync.write(png);
}
const tile = blank(64, 64), allsky = blank(64 * 27, 64 * 29);
const frame = (state, fov) => `<!doctype html><meta charset="utf-8">
<style>body{margin:0;background:#102335}#view{height:100vh;width:100vw}</style>
<div id="view"></div><script type="module">
import A from '/${state}.js';
await A.init;
const survey = A.imageHiPS('blank',{url:location.origin+'/blank',name:'Synthetic',requestMode:'same-origin',imgFormat:'png'});
await survey.query;
const a = A.aladin('#view',{survey,target:'25.795 -59.3',projection:'SIN',fov:${fov},cooFrame:'ICRS',
  hipsList:[],log:false,samp:false,showCooLocation:false,showZoomControl:false,showLayersControl:false,
  showFullscreenControl:false,showFrame:false,showShareControl:false,showProjectionControl:false,
  showReticle:true,reticleSize:12,reticleColor:'#ffca69',showFov:false,showStatusBar:false,backgroundColor:'#102335'});
a.setCooGrid({enabled:true,fmt:'sexagesimal',color:'#66e5cc',thickness:1.5,opacity:1,labelSize:13});
await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
window.a = a;
</script>`;
const html = `<!doctype html><meta charset="utf-8">
<style>
body{margin:20px;background:#09121d;color:#eef6ff;font:500 16px system-ui}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}
h1{font-size:22px;margin:0} header span{color:#ffca69}
main{display:grid;grid-template-columns:repeat(2,${width}px);gap:14px 18px}
h2{font-size:17px;margin:0} h2:last-of-type{color:#93e5d7}
iframe{width:${width}px;height:${height}px;display:block;border:0;outline:1px solid #334964}
p{margin:0 0 7px;color:#c1d6e8;font-variant-numeric:tabular-nums}
</style>
<header><h1>Declination labels across a small zoom</h1><span>+ &nbsp;Centre held at −59°18′00″</span></header>
<main><h2>Before</h2><h2>After</h2>
${fovs.flatMap(fov => ['before','after'].map(state =>
  `<div><p>${fov.toFixed(2)}° field</p><iframe src="/${state}/${fov}"></iframe></div>`
)).join('')}</main>`;
const browser = await chromium.launch({channel:'chromium',headless:true,args:['--enable-unsafe-swiftshader','--mute-audio']});
try {
    const page = await browser.newPage({viewport:{width:1338,height:820},deviceScaleFactor:1,serviceWorkers:'block'});
    page.on('pageerror', err => console.error(err.message));
    await page.route('**/*', route => {
        const url = new URL(route.request().url()), path = url.pathname;
        if (url.protocol==='data:' || url.protocol==='blob:') return route.continue();
        if (url.origin !== origin) return route.abort();
        const send = (contentType, body) => route.fulfill({contentType, body});
        if (path === '/') return send('text/html', html);
        if (path.startsWith('/before/') || path.startsWith('/after/')) {
            const [, state, fov] = path.split('/');
            return send('text/html', frame(state, Number(fov)));
        }
        if (bundles[path]) return send('text/javascript', bundles[path]);
        if (path === '/blank/properties') return send('text/plain', properties);
        if (path.endsWith('.png')) return send('image/png', path.endsWith('Allsky.png') ? allsky : tile);
        return route.fulfill({status:404});
    });
    await page.goto(origin);
    const frames = page.mainFrame().childFrames();
    for (const f of frames) await f.waitForFunction(()=>window.a !== undefined, null, {timeout:8000});
    await page.waitForLoadState('networkidle',{timeout:8000});
    if (frames.length !== 4) throw Error('Expected four viewers');
    const capture = PNG.sync.read(await page.screenshot({path:output,fullPage:true}));
    for (const f of frames) {
        const rect = await (await f.frameElement()).boundingBox();
        const rows = [];
        for (let y = 0; y < height; y++) {
            const i = 4 * (Math.round(rect.x) + width/2 + (Math.round(rect.y) + y)*capture.width);
            const [r,g,b] = capture.data.subarray(i,i+3);
            if (g > 175 && b > 140 && r < 160) rows.push(y);
        }
        if (!rows.length) throw Error('Grid not visible');
        // Compare the actual raster crossing nearest the centre with pix2world.
        const first = rows.sort((a,b) => Math.abs(a-height/2) - Math.abs(b-height/2))[0];
        const same = rows.filter(y=>Math.abs(y-first)<=2);
        const y = (Math.min(...same) + Math.max(...same) + 1)/2;
        const dec = await f.evaluate(([x,y])=>window.a.pix2world(x,y)[1],[width/2,y]);
        const path = new URL(f.url()).pathname;
        const expected = path.endsWith('/1.4') ? -59.25 : -59-20/60;
        console.log(path, 'centre-column y',y,'px  Dec',dec.toFixed(5),'deg');
        if (Math.abs(dec - expected) > 1.5 * 1.4 / width) throw Error('Unexpected raster crossing');
    }
} finally { await browser.close(); }
