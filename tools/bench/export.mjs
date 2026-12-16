// Compact derived measurements only. Retain the order of the matched pairs.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {MODES, checkQuality} from './scene.mjs';

const [m5, rtx] = process.argv.slice(2);
assert(m5 && rtx, 'Specify the M5 Pro and RTX 4060 Ti results folders');
const data = async (...path) => JSON.parse(await readFile(join(...path), 'utf8'));
const us = (ms) => Number((ms * 1000).toFixed(5));
const round = (value) => Number(value.toPrecision(6));
const timing = [],
  quality = [];
let browser;

function unique(list, predicate) {
  const values = list.filter(predicate);
  assert.equal(values.length, 1, 'Missing or duplicated result');
  return values[0];
}

function series(raw, chip, kind, depth) {
  const {runs, pairs, filter, samples, timers} = raw;
  const aligned = kind === 'aligned';
  const batch = depth ? 24 : 6;
  const widths = depth ? [3200] : [1280, 3200];
  assert.equal(raw.job, depth ? 'depth' : 'timing');
  assert.equal(raw.browserName, 'chromium');
  assert.equal(raw.layout ?? 'independent', aligned ? 'aligned' : 'independent');
  assert.equal(filter, kind === 'linear' ? 'linear' : 'nearest');
  assert.equal(runs.length, pairs * 2);
  assert.deepEqual([pairs, samples, timers, raw.warmup], depth ? [4, 7, 5, 2] : [6, 11, 7, 3]);
  const gl = runs.filter((r) => r.api === 'gl');
  const gpu = runs.filter((r) => r.api === 'gpu');
  for (let i = 0; i < pairs; i++) {
    assert.equal(runs[2 * i].api, [0, 3, 4].includes(i) ? 'gl' : 'gpu');
    for (const list of [gl, gpu]) {
      const r = list[i];
      browser ??= r.browser;
      assert.equal(r.browser, browser);
      assert.equal(r.batchSize, batch);
      assert.equal(r.seed, 123 + 101 * i);
      assert.equal(r.filter, filter);
      assert.equal(r.info.timer, true);
      assert.deepEqual(r.info, list[0].info);
      assert.equal(r.rows.length, widths.length * 8);
      assert.deepEqual(
        r.probes.map((p) => p.w),
        i % 2 ? widths.slice().reverse() : widths
      );
    }
    assert(gl[i].info.renderer.includes(chip === 'm5' ? 'M5 Pro' : '4060 Ti'));
    assert.equal(gpu[i].info.vendor, chip === 'm5' ? 'apple' : 'nvidia');
    assert.equal(gpu[i].info.isFallbackAdapter, false);
    for (const [j, p] of gl[i].probes.entries()) {
      assert.equal(p.pixels.length, batch);
      const q = gpu[i].probes[j];
      assert.equal(q.pixels.length, batch);
      assert(
        p.pixels.every(
          (rgba, f) => rgba[3] === 255 && rgba.every((v, k) => Math.abs(v - q.pixels[f][k]) <= 1)
        )
      );
    }
  }
  for (const width of widths) {
    function durations(group, mode, layers, fused, key) {
      return group.map(({rows}) => {
        const row = unique(
          rows,
          (r) => r.mode === mode && r.w === width && r.layers === layers && !!r.fused === fused
        );
        assert.equal(row.h, width / 2);
        const vals = row[key];
        assert.equal(vals.length, key === 'wall' ? samples : timers);
        assert(vals.every((v) => Number.isFinite(v) && v >= 0));
        const median = vals.slice().sort((a, b) => a - b)[(vals.length - 1) / 2];
        return us(median / (mode === 'sync' ? 1 : batch));
      });
    }
    const sync = {
      gl: durations(gl, 'sync', 0, false, 'wall'),
      gpu: durations(gpu, 'sync', 0, false, 'wall'),
    };
    const paths = {};
    for (const mode of MODES) {
      const path = {};
      for (const workload of aligned ? ['four', 'fused'] : ['four', 'one']) {
        const get = (group) => {
          const values = (key) =>
            durations(group, mode, workload === 'one' ? 1 : 4, workload === 'fused', key);
          return {wall: values('wall'), timer: values('gpu')};
        };
        path[workload] = {gl: get(gl), gpu: get(gpu)};
      }
      paths[mode] = path;
    }
    timing.push({chip, kind, width, batch, sync, paths});
  }
}

for (const [chip, root] of [
  ['m5', m5],
  ['rtx', rtx],
]) {
  for (const kind of ['aligned', 'nearest', 'linear']) {
    const raw = await data(root, kind, 'timing.json');
    series(raw, chip, kind, false);
    if (kind !== 'linear') {
      const probe = await data(root, kind, 'quality.json');
      probe.layout ??= 'independent';
      checkQuality(probe, kind === 'aligned' ? 'aligned' : 'independent');
      assert.equal(probe.filter, raw.filter);
      assert.equal(probe.platform, raw.platform);
      for (const session of probe.runs) {
        const first = raw.runs.find((r) => r.api === session.api);
        assert.equal(session.browser, browser);
        assert.deepEqual(session.info, first.info);
      }
    }
    if (chip === 'rtx' && kind !== 'linear')
      series(await data(root, kind, 'depth.json'), chip, kind, true);
  }
  const aligned = await data(root, 'aligned', 'fusion-1280.json');
  const angular = await data(root, 'nearest', 'quality-1280.json');
  for (const mode of MODES) {
    const f = unique(aligned, (x) => x.mode === mode);
    const q = unique(angular, (x) => x.mode === mode);
    assert([f, q].every((row) => row.w === 1280 && row.h === 640));
    assert.equal(q.filter, 'nearest');
    const rays = q.measurements.map(({api, missed, extra, errors}) => ({
      api,
      missed,
      extra,
      peak: round(errors.domain.peak),
      rim: round(errors.rim.p99),
      cap: round(errors.cap.p99),
    }));
    assert.deepEqual(
      rays.map((r) => r.api),
      ['gl', 'gpu']
    );
    const colour = ({n, mask, exact, peak}) => {
      assert(n > 0 && exact >= 0 && exact <= n && mask === 0 && peak >= 0 && peak <= 255);
      return {n, mask, changed: n - exact, peak};
    };
    quality.push({
      chip,
      mode,
      domain: q.domain,
      rays,
      gl: colour(f.gl),
      gpu: colour(f.gpu),
      crossSingle: colour(f.crossSingle),
      crossMulti: colour(f.crossMulti),
    });
  }
}
console.log(JSON.stringify({browser, timing, quality}));
