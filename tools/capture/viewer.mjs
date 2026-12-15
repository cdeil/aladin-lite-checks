import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { webkit } from 'playwright-core';
import { PNG } from 'pngjs';

const width = 1600;
const height = 950;
const scale = 2;
const cropSize = 96;
export const pageTemplate = (variant, catalog, {projection='MOL',fov=360,target='0 +0'} = {}) => `<!DOCTYPE html>
<meta charset="UTF-8">
<title>Synthetic HiPS capture</title>
<style>html, body, #viewer { width:100%; height:100%; margin:0; background:black; }</style>
<div id="viewer"></div>
<script type="module">
import A from '/${variant}/aladin.js';
await A.init;
const survey = A.imageHiPS('synthetic', {
  url: location.origin + '/hips/${catalog}',
  name: 'Synthetic HiPS spots',
  requestMode: 'same-origin',
  imgFormat: 'png',
});
await survey.query;
window.viewer = A.aladin('#viewer', {
  survey, projection: '${projection}', cooFrame: 'ICRS', fov: ${fov}, target: '${target}',
  hipsList: [], log: false, samp: false, showReticle: false, showSettingsControl: false,
  showZoomControl: false, showSimbadPointerControl: false, showLayersControl: false,
  showCooLocation: false, showProjectionControl: false, showFov: false, showFrame: false,
  showFullscreenControl: false, showShareControl: false, showCooGridControl: false,
  showStatusBar: false,
});
</script>`;

function serve(scratch) {
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    const page = path.match(/^\/(before|after|candidate)\/([A-Za-z0-9-]+)$/);
    const bundle = path.match(/^\/(before|after|candidate)\/aladin\.js$/);
    const survey = path.match(/^\/hips\/([A-Za-z0-9-]+)\/(.+)$/);
    const fixture = survey && join(scratch, survey[1]);
    let file;
    let mime = 'text/plain';
    if (page) return res.writeHead(200, {'Content-Type': 'text/html'}).end(pageTemplate(page[1], page[2]));
    if (bundle) {
      file = join(scratch, bundle[1], 'dist', 'aladin.js');
      mime = 'text/javascript';
    } else if (survey && survey[2] === 'properties') {
      file = join(fixture, 'properties');
    } else if (survey && /^Norder3\/(Allsky|Dir0\/Npix[0-9]+)\.png$/.test(survey[2])) {
      file = join(fixture, survey[2]);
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
}

function observeMeshes() {
  const gl = WebGL2RenderingContext.prototype;
  const writeBuffer = gl.bufferData;
  const setAttribute = gl.vertexAttribPointer;
  const drawElements = gl.drawElements;
  const buffers = new WeakMap();
  const arrays = new WeakMap();
  let selected = [];
  let drawn = new Set();
  let requested, benchmark;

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
      if (selected.some((item) => item.vao === vao && item.indices.length === count)
          && this.getUniformLocation(this.getParameter(this.CURRENT_PROGRAM), 'tex') !== null) {
        drawn.add(vao);
        if (requested) {
          const {drawsPerBatch, drawBatches, warmup} = requested;
          requested = undefined;
          const values = [];
          const errors = [];
          const pixel = new Uint8Array(4);
          const fence = () => this.readPixels(this.drawingBufferWidth >> 1, this.drawingBufferHeight >> 1, 1, 1, this.RGBA, this.UNSIGNED_BYTE, pixel);
          // Keep the exact HiPS program, uniforms, texture and VAO bound throughout.
          // Sample the same framebuffer before starting the timer and after each draw.
          const sameTarget = this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)
            === this.getParameter(this.READ_FRAMEBUFFER_BINDING);
          for (let i = -warmup; i < drawBatches; i++) {
            fence();
            const t0 = performance.now();
            for (let j = 0; j < drawsPerBatch; j++) {
              drawElements.apply(this, arguments);
              fence();
            }
            const elapsed = performance.now() - t0;
            if (i >= 0) values.push(elapsed / drawsPerBatch);
            const error = this.getError();
            if (error !== this.NO_ERROR) errors.push(error);
          }
          benchmark = {values, errors, sameTarget, count, size: [this.drawingBufferWidth, this.drawingBufferHeight],
            timerQueryAvailable: this.getSupportedExtensions().includes('EXT_disjoint_timer_query_webgl2')};
        }
      }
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
    begin(protocol) { selected = []; drawn = new Set(); requested = protocol; benchmark = undefined; },
    ready() { return selected.length > 0; },
    hasDraw() { return selected.length === 1 && drawn.has(selected[0].vao); },
    take() {
      if (selected.length !== 1) throw Error(`Expected one ray-tracing upload, saw ${selected.length}`);
      const {vertices, indices, vao} = selected[0];
      return { vertices: encode(vertices), indices: encode(indices), drawn: drawn.has(vao), benchmark };
    },
  };
}

export function crop(im, center, size = cropSize) {
  const [left, top] = center.map((v) => Math.round(v) - size / 2);
  assert(left >= 0 && top >= 0 && left + size <= im.width && top + size <= im.height);
  const region = new PNG({width:size, height:size});
  PNG.bitblt(im, region, left, top, size, size, 0, 0);
  return {region, center: [center[0] - left, center[1] - top]};
}

export function redSpotMetrics(region, center) {
  let total = 0;
  let weightedX = 0;
  let weightedY = 0;
  let halfMaximumPixels = 0;
  for (let offset = 0; offset < region.data.length; offset += 4) {
    const excess = region.data[offset] - Math.max(region.data[offset + 1], region.data[offset + 2]);
    if (excess <= 4) continue;
    const pixel = offset / 4;
    const x = pixel % region.width;
    const y = Math.floor(pixel / region.width);
    assert(x > 0 && x < region.width - 1 && y > 0 && y < region.height - 1,
      'Spot reaches the edge of its crop');
    total += excess;
    weightedX += excess * (x + 0.5);
    weightedY += excess * (y + 0.5);
    if (excess >= 128) halfMaximumPixels++;
  }
  const centroidError = total ? Math.hypot(weightedX / total - center[0], weightedY / total - center[1]) : null;
  return { redExcessSum: total, halfMaximumPixels, centroidErrorDevicePx: centroidError === null ? null : Number(centroidError.toFixed(3)) };
}

export async function startViewer(scratch) {
  const server = serve(scratch);
  const errors = [];
  let browser;
  async function close() {
    await browser?.close();
    server.close();
  }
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
    async function open(variant, catalog = 'fixture', observe = true) {
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(`${variant}: ${error.message}`));
      if (observe) await page.addInitScript(observeMeshes);
      await Promise.all([
        page.waitForResponse((response) =>
          response.ok() && response.url() === origin + '/hips/' + catalog + '/Norder3/Allsky.png'),
        page.goto(origin + '/' + variant + '/' + catalog),
      ]);
      await page.waitForFunction((observe) => window.viewer && (!observe || window.meshCapture.ready()), observe);
      await page.waitForLoadState('networkidle');
      return page;
    }
    const browserInfo = {engine:'WebKit', version:browser.version(), cssViewport:[width,height], devicePixelRatio:scale};
    return {open, close, browserInfo, scale, cropSize, errors};
  } catch (error) {
    await close();
    throw error;
  }
}
