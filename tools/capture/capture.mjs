import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { endianness } from 'node:os';
import { webkit } from 'playwright-core';
import { PNG } from 'pngjs';

const [scratchArgument, outputArgument] = process.argv.slice(2);
assert(scratchArgument && outputArgument, 'Usage: node capture.mjs <scratch> <output>');
assert.equal(endianness(), 'LE', 'GPU fixtures are raw little-endian bytes');
const scratch = resolve(scratchArgument);
const output = resolve(outputArgument);
const variants = ['before', 'after'];
const codes = ['AIT', 'TAN', 'STG', 'SIN', 'ZEA', 'MER', 'MOL'];
const fixture = join(scratch, 'fixture');
const spots = JSON.parse(await readFile(join(fixture, 'spots.json'), 'utf8'));
const width = 1600;
const height = 950;
const scale = 2;
const cropSize = 96;
const pages = {};
const pageTemplate = (variant) => `<!DOCTYPE html>
<meta charset="UTF-8">
<title>Synthetic HiPS capture</title>
<style>html, body, #viewer { width:100%; height:100%; margin:0; background:black; }</style>
<div id="viewer"></div>
<script type="module">
import A from '/${variant}/aladin.js';
await A.init;
const survey = A.imageHiPS('synthetic', {
  url: location.origin + '/hips',
  name: 'Synthetic HiPS spots',
  requestMode: 'same-origin',
  imgFormat: 'png',
});
await survey.query;
window.viewer = A.aladin('#viewer', {
  survey, projection: 'MOL', cooFrame: 'ICRS', fov: 360, target: '0 +0',
  hipsList: [], log: false, samp: false, showReticle: false, showSettingsControl: false,
  showZoomControl: false, showSimbadPointerControl: false, showLayersControl: false,
  showCooLocation: false, showProjectionControl: false, showFov: false, showFrame: false,
  showFullscreenControl: false, showShareControl: false, showCooGridControl: false,
  showStatusBar: false,
});
</script>`;

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  const page = path.match(/^\/(before|after)$/);
  const bundle = path.match(/^\/(before|after)\/aladin\.js$/);
  let file;
  let mime = 'text/plain';
  if (page) return res.writeHead(200, {'Content-Type': 'text/html'}).end(pageTemplate(page[1]));
  if (bundle) {
    file = join(scratch, bundle[1], 'dist', 'aladin.js');
    mime = 'text/javascript';
  } else if (path === '/hips/properties') {
    file = join(fixture, 'properties');
  } else if (/^\/hips\/Norder3\/(Allsky|Dir0\/Npix[0-9]+)\.png$/.test(path)) {
    file = join(fixture, path.slice('/hips/'.length));
    mime = 'image/png';
  } else {
    return res.writeHead(404).end();
  }
  try {
    let bytes;
    try {
      bytes = await readFile(file);
    } catch (error) {
      if (!path.includes('/Dir0/Npix') || error.code !== 'ENOENT') throw error;
      bytes = await readFile(join(fixture, 'empty.png'));
    }
    res.writeHead(200, {'Content-Type': mime}).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});

function observeMeshes() {
  const gl = WebGL2RenderingContext.prototype;
  const writeBuffer = gl.bufferData;
  const setAttribute = gl.vertexAttribPointer;
  const drawElements = gl.drawElements;
  const buffers = new WeakMap();
  const arrays = new WeakMap();
  let selected = [];
  let drawn = new Set();

  gl.bufferData = function (target, data, usage, offset = 0, length = 0) {
    const result = writeBuffer.apply(this, arguments);
    if (usage !== this.STATIC_DRAW ||
        !(data instanceof Float32Array || data instanceof Uint16Array)) return result;
    const binding = target === this.ARRAY_BUFFER ? this.ARRAY_BUFFER_BINDING :
      target === this.ELEMENT_ARRAY_BUFFER ? this.ELEMENT_ARRAY_BUFFER_BINDING : null;
    if (binding === null) return result;
    const bound = this.getParameter(binding);
    if (bound) buffers.set(bound, data.slice(offset, length ? offset + length : undefined));
    const vao = this.getParameter(this.VERTEX_ARRAY_BINDING);
    if (target === this.ELEMENT_ARRAY_BUFFER && arrays.has(vao)) {
      const pair = arrays.get(vao);
      if (pair.secondAttribute && data instanceof Uint16Array) {
        selected.push({vao, vertices: buffers.get(pair.buffer), indices: buffers.get(bound)});
      }
    }
    return result;
  };

  gl.vertexAttribPointer = function (index, size, type, normalized, stride, offset) {
    const result = setAttribute.apply(this, arguments);
    if (stride !== 20 || type !== this.FLOAT || normalized) return result;
    const vao = this.getParameter(this.VERTEX_ARRAY_BINDING);
    const buffer = this.getParameter(this.ARRAY_BUFFER_BINDING);
    if (!vao || !(buffers.get(buffer) instanceof Float32Array)) return result;
    if (index === 0 && size === 2 && offset === 0) arrays.set(vao, { buffer });
    if (index === 1 && size === 3 && offset === 8 && arrays.get(vao)?.buffer === buffer) {
      arrays.get(vao).secondAttribute = true;
    }
    return result;
  };

  gl.drawElements = function (mode, count, type) {
    if (mode === this.TRIANGLES && type === this.UNSIGNED_SHORT) {
      const vao = this.getParameter(this.VERTEX_ARRAY_BINDING);
      if (selected.some((item) => item.vao === vao && item.indices.length === count)) drawn.add(vao);
    }
    return drawElements.apply(this, arguments);
  };

  function encode(array) {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return btoa(text);
  }

  window.meshCapture = {
    begin() { selected = []; drawn = new Set(); },
    ready() { return selected.length > 0; },
    hasDraw() { return selected.length === 1 && drawn.has(selected[0].vao); },
    take() {
      if (selected.length !== 1) throw Error(`Expected one ray-tracing upload, saw ${selected.length}`);
      const {vertices, indices, vao} = selected[0];
      return { vertices: encode(vertices), indices: encode(indices), drawn: drawn.has(vao) };
    },
  };
}

function validatePair(before, after) {
  assert.equal(before.vertices.length, after.vertices.length, 'Vertex upload lengths differ');
  assert(before.indices.equals(after.indices), 'Index uploads differ');
  assert.equal(before.vertices.length % 20, 0);
  assert.equal(before.indices.length % 6, 0);
  const vertices = before.vertices.length / 20;
  let changed = 0;
  for (let i = 0; i < vertices; i++) {
    const offset = i * 20;
    assert(before.vertices.subarray(offset, offset + 8).equals(after.vertices.subarray(offset, offset + 8)),
      `Clip coordinates changed at vertex ${i}`);
    if (!before.vertices.subarray(offset + 8, offset + 20).equals(after.vertices.subarray(offset + 8, offset + 20))) changed++;
    for (const phase of [before, after]) {
      for (let n = 0; n < 20; n += 4) assert(Number.isFinite(phase.vertices.readFloatLE(offset + n)));
    }
  }
  for (let offset = 0; offset < before.indices.length; offset += 2) {
    assert(before.indices.readUInt16LE(offset) < vertices, 'Index outside uploaded vertex array');
  }
  return {vertices, triangles: before.indices.length / 6, changedDirections: changed};
}

function crop(im, center) {
  const [left, top] = center.map((v) => Math.round(v) - cropSize / 2);
  assert(left >= 0 && top >= 0 && left + cropSize <= im.width && top + cropSize <= im.height);
  const region = new PNG({width:cropSize, height:cropSize});
  PNG.bitblt(im, region, left, top, cropSize, cropSize, 0, 0);
  return {region, center: [center[0] - left, center[1] - top]};
}

function redSpotMetrics(region, center) {
  let total = 0;
  let weightedX = 0;
  let weightedY = 0;
  let halfMaximumPixels = 0;
  for (let offset = 0; offset < region.data.length; offset += 4) {
    const excess = region.data[offset] - Math.max(region.data[offset + 1], region.data[offset + 2]);
    if (excess <= 4) continue;
    const pixel = offset / 4;
    total += excess;
    weightedX += excess * (pixel % region.width + 0.5);
    weightedY += excess * (Math.floor(pixel / region.width) + 0.5);
    if (excess >= 128) halfMaximumPixels++;
  }
  const centroidError = total ? Math.hypot(weightedX / total - center[0], weightedY / total - center[1]) : null;
  return { redExcessSum: total, halfMaximumPixels, centroidErrorDevicePx: centroidError === null ? null : Number(centroidError.toFixed(3)) };
}

let browser;
try {
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await webkit.launch({headless:true});
  const context = await browser.newContext({viewport:{width,height}, deviceScaleFactor:scale});
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin || url.protocol === 'data:' || url.protocol === 'blob:'
      ? route.continue() : route.abort();
  });
  const errors = [];
  for (const variant of variants) {
    const page = await context.newPage();
    pages[variant] = page;
    page.on('pageerror', (error) => errors.push(`${variant}: ${error.message}`));
    await page.addInitScript(observeMeshes);
    await Promise.all([
      page.waitForResponse((response) => response.ok() && response.url() === origin + '/hips/Norder3/Allsky.png'),
      page.goto(origin + '/' + variant),
    ]);
    await page.waitForFunction(() => window.viewer && window.meshCapture.ready());
    await page.waitForLoadState('networkidle');
  }

  const analysis = {};
  const images = {};
  for (const code of codes) {
    const pair = {};
    for (const variant of variants) {
      const page = pages[variant];
      await page.bringToFront();
      await page.evaluate((name) => {
        window.meshCapture.begin();
        window.viewer.setProjection(name);
      }, code);
      await page.waitForFunction(() => window.meshCapture.ready());
      await page.waitForFunction(() => window.meshCapture.hasDraw());
      if (code === 'AIT') await page.waitForLoadState('networkidle');
      const raw = await page.evaluate(() => window.meshCapture.take());
      pair[variant] = {
        vertices: Buffer.from(raw.vertices, 'base64'),
        indices: Buffer.from(raw.indices, 'base64'),
        drawn: raw.drawn,
      };
      if (code === 'AIT') {
        const centers = await page.evaluate((catalog) => catalog.map((spot) =>
          Array.from(window.viewer.world2pix(spot.longitude, spot.latitude))), spots);
        images[variant] = {centers, im:PNG.sync.read(await page.screenshot())};
      }
    }
    analysis[code] = {
      ...validatePair(pair.before, pair.after),
      drawn: {before: pair.before.drawn, after: pair.after.drawn},
    };
    if (code !== 'AIT') assert.equal(analysis[code].changedDirections, 0, code);
    const folder = join(output, code);
    await mkdir(folder, {recursive:true});
    await writeFile(join(folder, 'before.f32'), pair.before.vertices);
    await writeFile(join(folder, 'after.f32'), pair.after.vertices);
    await writeFile(join(folder, 'indices.u16'), pair.before.indices);
    process.stdout.write(`${code}: ${JSON.stringify(analysis[code])}\n`);
  }

  const cases = [];
  for (const [index, spot] of spots.entries()) {
    const folder = join(output, 'spots', spot.id);
    await mkdir(folder, {recursive:true});
    const paths = {};
    const metrics = {};
    let beforePixels;
    const [x,y] = images.before.centers[index].map((v) => scale * v);
    assert.deepEqual(images.before.centers[index], images.after.centers[index], 'Projection centers differ');
    let center;
    for (const v of variants) {
      const result = crop(images[v].im, [x, y]);
      center = result.center;
      metrics[v] = redSpotMetrics(result.region, center);
      if (v === 'before') beforePixels = result.region.data;
      else metrics.pixelsIdentical = beforePixels.equals(result.region.data);
      paths[v] = `spots/${spot.id}/${v}.png`;
      await writeFile(join(output, paths[v]), PNG.sync.write(result.region));
    }
    assert.equal(metrics.pixelsIdentical, spot.id === 'control', `Unexpected RGB difference for ${spot.id}`);
    assert(metrics.after.halfMaximumPixels > 0, `Missing rendered spot after the change: ${spot.id}`);
    cases.push({...spot, ...paths, center, width:cropSize, height:cropSize, pixelMetrics:metrics});
  }
  assert.deepEqual(errors, []);
  const manifest = {
    browser: {engine:'WebKit', version:browser.version(), cssViewport:[width,height], devicePixelRatio:scale},
    revisions:{before:'7cf8b0f0d31903c5328c44121fef901f45b1f234', after:'25642c0cca0e20561df994888c55955b0188ca2c'},
    mesh:analysis,
    cases,
  };
  await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
} finally {
  await browser?.close();
  server.close();
}
