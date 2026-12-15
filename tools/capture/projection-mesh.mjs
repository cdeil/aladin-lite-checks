import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cpus, endianness } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { startViewer, crop, redSpotMetrics } from './viewer.mjs';

const [scratchArgument, outputArgument] = process.argv.slice(2);
assert(scratchArgument && outputArgument, 'Usage: node projection-mesh.mjs <scratch> <output>');
assert.equal(endianness(), 'LE');
const scratch = resolve(scratchArgument);
const output = resolve(outputArgument);
const baseline = fileURLToPath(new URL('../../public/checks/hips-rim/captures/', import.meta.url));
const shared = '../../hips-rim/captures';
const versions = ['before', 'rim', 'after'];
const codes = ['AIT', 'MOL', 'SIN', 'ZEA', 'MER', 'TAN', 'STG'];
const bundles = {before:'before', rim:'after', after:'candidate'};
const revisions = {};
for (const v of versions) {
  revisions[v] = (await readFile(join(scratch, bundles[v], 'revision'), 'utf8')).trim();
  assert.match(revisions[v], /^[0-9a-f]{40}$/);
}
const original = JSON.parse(await readFile(join(baseline, 'manifest.json'), 'utf8'));
assert.equal(revisions.before, original.revisions.before);
assert.equal(revisions.rim, original.revisions.after);

const protocol = {
  cpu: cpus()[0].model, batches: 24, warmupBatches: 3, switchesPerBatch: 32,
  drawBatches: 18, drawsPerBatch: 16, drawWarmupBatchesPerRound: 2,
};
const orders = [
  ['before','rim','after'], ['after','rim','before'],
  ['rim','after','before'], ['before','after','rim'],
  ['after','before','rim'], ['rim','before','after'],
];
const fromProjection = code => code === 'STG' ? 'TAN' : 'STG';
const viewer = await startViewer(scratch);
const manifest = {browser: viewer.browserInfo, revisions, mesh:{}, cases:[], protocol, timing:{}};
const samples = {};

function summarize(values) {
  const sorted = [...values].sort((a,b) => a - b);
  const median = a => (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2;
  const half = sorted.length / 2;
  return {median:median(sorted), q1:median(sorted.slice(0, half)), q3:median(sorted.slice(half))};
}

async function bufferPaths(code, v, raw) {
  const vertices = Buffer.from(raw.vertices,'base64');
  const indices = Buffer.from(raw.indices,'base64');
  assert(raw.drawn && vertices.length && indices.length);
  assert.equal(vertices.length % 20, 0);
  assert.equal(indices.length % 6, 0);
  for (let i = 0; i < vertices.length; i += 4) assert(Number.isFinite(vertices.readFloatLE(i)));
  for (let i = 0; i < indices.length; i += 2) assert(indices.readUInt16LE(i) < vertices.length / 20);
  async function store(buffer, name) {
    const path = code + '/' + name;
    const before = name === 'after.f32' ? 'before.f32' : name;
    if (buffer.equals(await readFile(join(baseline, code, before)))) return shared + '/' + code + '/' + before;
    if (buffer.equals(await readFile(join(baseline, path)))) return shared + '/' + path;
    assert.equal(v,'after', 'Rebuilt reference disagrees with original capture');
    assert(!['TAN','STG'].includes(code), 'Control mesh changed');
    await mkdir(join(output, code), {recursive:true});
    await writeFile(join(output, path), buffer);
    return path;
  }
  return {
    vertices:vertices.length / 20, triangles:indices.length / 6,
    vertexBytes:vertices.length, indexBytes:indices.length,
    vertexPath:await store(vertices, v === 'before' ? 'before.f32' : 'after.f32'),
    indexPath:await store(indices, 'indices.u16'),
  };
}

async function saveSpot(spot, images) {
  const size = spot.projection === 'MER' ? 48 : viewer.cropSize;
  const pixelMetrics = {}, paths = {};
  const reference = images.before;
  const center = reference.center;
  const folder = join(output, 'spots', spot.id);
  for (const v of versions) {
    const {region} = images[v];
    assert.deepEqual(images[v].center, center);
    const bytes = PNG.sync.write(region);
    pixelMetrics[v] = redSpotMetrics(region, center);
    if (v === 'after') assert(pixelMetrics[v].halfMaximumPixels > 0, spot.id);
    const relative = 'spots/' + spot.id + '/' + v + '.png';
    if (spot.projection === 'AIT' && v !== 'after') {
      const file = 'spots/' + spot.id + '/' + (v === 'rim' ? 'after' : 'before') + '.png';
      if (PNG.sync.read(await readFile(join(baseline,file))).data.equals(region.data)) {
        paths[v] = shared + '/' + file;
        continue;
      }
    }
    if (v !== 'before' && reference.region.data.equals(region.data)) {
      paths[v] = paths.before;
    } else {
      await mkdir(folder, {recursive:true});
      await writeFile(join(output,relative),bytes);
      paths[v] = relative;
    }
  }
  pixelMetrics.pixelsIdentical = paths.before === paths.after;
  if (['TAN','STG'].includes(spot.projection)) assert(pixelMetrics.pixelsIdentical);
  if (spot.id === 'control') spot.description = 'An interior spot away from the original rim adjustment.';
  if (spot.id === 'polar-south') spot.description = 'A compact spot in the southern polar cap.';
  manifest.cases.push({...spot, ...paths, center, width:size, height:size, pixelMetrics});
  console.log(spot.id, versions.map(v => [pixelMetrics[v].halfMaximumPixels, pixelMetrics[v].centroidErrorDevicePx]));
}

async function draw(page, code, draws) {
  await page.bringToFront();
  await page.evaluate(({code, from, draws})=>{
    window.viewer.setProjection(from);
    window.meshCapture.begin(draws);
    window.viewer.setProjection(code);
    window.viewer.setZoomFactor(1);
  }, {code, from:fromProjection(code), draws});
  await page.waitForFunction(()=>window.meshCapture.hasDraw());
  assert.equal(await page.evaluate(()=>window.viewer.getProjectionName()),code);
}

async function record(code) {
  const folder = code === 'AIT' ? 'fixture' : code;
  const spots = JSON.parse(await readFile(join(scratch,folder,'spots.json'),'utf8'));
  const images = spots.map(()=>({}));
  const meshes = manifest.mesh[code] = {};
  const timing = manifest.timing[code] = {from:fromProjection(code)};
  const pages = {};
  const draws = {drawBatches: protocol.drawBatches / orders.length,
    drawsPerBatch: protocol.drawsPerBatch, warmup: protocol.drawWarmupBatchesPerRound};
  for (const v of versions) {
    const page = pages[v] = await viewer.open(bundles[v],folder);
    await draw(page,code);
    await page.waitForLoadState('networkidle');
    const raw = await page.evaluate(()=>window.meshCapture.take());
    meshes[v] = await bufferPaths(code,v,raw);
    const centers = await page.evaluate(spots=>spots.map(spot=>
      Array.from(window.viewer.world2pix(spot.longitude, spot.latitude))),spots);
    const im = PNG.sync.read(await page.screenshot());
    for (const [i, spot] of spots.entries()) {
      const [x,y] = centers[i].map(c=>c * viewer.scale);
      const aspect = code === 'AIT' || code === 'MOL' ? 2 : 1;
      assert(Math.abs(x - im.width / 2 * (1 + spot.x)) < 0.01, 'Projected x disagrees');
      assert(Math.abs(y - (im.height / 2 - im.width / 2 * spot.y / aspect)) < 0.01, 'Projected y disagrees');
      images[i][v] = crop(im,[x,y],code === 'MER' ? 48 : viewer.cropSize);
    }
    samples[code][v] = {switch:[], draw:[]};
  }
  for (const [i,spot] of spots.entries()) await saveSpot(spot,images[i]);
  for (const order of orders) {
    for (const v of order) {
      const page = pages[v];
      await draw(page,code,draws);
      const batch = await page.evaluate(()=>window.meshCapture.take().benchmark);
      assert.deepEqual(batch.errors,[]);
      assert(batch.sameTarget);
      assert.equal(batch.count,meshes[v].triangles*3);
      assert.deepEqual(batch.size,viewer.browserInfo.cssViewport.map(x=>x*viewer.scale));
      protocol.timerQueryAvailable = batch.timerQueryAvailable;
      samples[code][v].draw.push(...batch.values);
    }
  }
  for (const v of versions) {
    await pages[v].close();
    const times = samples[code][v].draw;
    assert.equal(times.length,protocol.drawBatches);
    const {median,q1,q3} = summarize(times);
    timing[v] = {drawMedianMs:median,drawQ1Ms:q1,drawQ3Ms:q3};
  }
  console.log(code, 'draw', versions.map(v=>timing[v].drawMedianMs));
}

async function switchTiming() {
  // A fresh viewer without WebGL observation hooks for the synchronous switch measurement.
  const pages = {};
  for (const v of versions) pages[v] = await viewer.open(bundles[v],'fixture',false);
  protocol.clockTickMs = await pages.after.evaluate(() => {
    let start = performance.now(), last = start, minimum = Infinity;
    for (let i = 0; i < 1_000_000 && last - start < 20; i++) {
      const current = performance.now();
      if (current > last) minimum = Math.min(minimum, current - last);
      last = current;
    }
    return Number.isFinite(minimum) ? Number(minimum.toFixed(6)) : null;
  });
  for (const code of codes) {
    const entry = manifest.timing[code];
    for (let i = -protocol.warmupBatches; i < protocol.batches; i++) {
      for (const v of orders[(i+orders.length) % orders.length]) {
        const page = pages[v];
        await page.bringToFront();
        const mean = await page.evaluate(({code,from,n})=>{
          let duration = 0;
          for (let j = 0; j < n; j++) {
            window.viewer.setProjection(from);
            window.viewer.setZoomFactor(1);
            const t0 = performance.now();
            window.viewer.setProjection(code);
            duration += performance.now() - t0;
          }
          if (window.viewer.getProjectionName() !== code) throw Error(code);
          return duration / n;
        }, {code,from:entry.from,n:protocol.switchesPerBatch});
        if (i >= 0) samples[code][v].switch.push(mean);
      }
    }
    for (const v of versions) {
      const times = samples[code][v].switch;
      assert.equal(times.length, protocol.batches);
      const {median,q1,q3} = summarize(times);
      Object.assign(entry[v], {medianMs:median,q1Ms:q1,q3Ms:q3});
    }
    console.log(code,'switch',versions.map(v=>entry[v].medianMs));
  }
}

try {
  for (const code of codes) {
    samples[code] = {};
    await record(code);
  }
  await switchTiming();
  assert.deepEqual(viewer.errors, []);
  await writeFile(join(output,'timing.json'),JSON.stringify(samples,null,2)+'\n');
  await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
} finally {
  await viewer.close();
}
