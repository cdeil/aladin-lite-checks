import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { endianness } from 'node:os';
import { startViewer, crop, redSpotMetrics } from './viewer.mjs';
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

const {open, close, errors, browserInfo, scale, cropSize} = await startViewer(scratch);
try {
  const pages = {};
  for (const variant of variants) pages[variant] = await open(variant);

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
    browser: browserInfo,
    revisions:{before:'7cf8b0f0d31903c5328c44121fef901f45b1f234', after:'25642c0cca0e20561df994888c55955b0188ca2c'},
    mesh:analysis,
    cases,
  };
  await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
} finally {
  await close();
}
