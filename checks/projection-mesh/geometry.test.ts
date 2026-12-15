import {expect, test} from 'bun:test';
import {MeshPair, analyticRay, FULL_DOMAIN, PROJECTIONS} from '../hips-rim/engine.ts';
import {measure} from './measure.ts';

function vertices(points: number[][]) {
  return Float32Array.from(points.flatMap(([x,y]) => [x, y, ...analyticRay('TAN', x, y)!]));
}

test('independent meshes expose newly missed, recovered and common positions', () => {
  const before = vertices([[-1,-1], [0.5,-1], [0.5,1], [-1,1]]);
  const after = vertices([[-0.5,-1], [1,-1], [1,1], [-0.5,1], [0,0]]);
  const mesh = new MeshPair('TAN', before, after, Uint16Array.of(0,1,2, 0,2,3),
    Uint16Array.of(0,1,4, 1,2,4, 2,3,4, 3,0,4));
  const left = mesh.sample(-0.75,0)!;
  const right = mesh.sample(0.75,0)!;
  expect(left.before).toBeTruthy();
  expect(left.after).toBeNull();
  expect(right.before).toBeNull();
  expect(right.after).toBeTruthy();
  expect(mesh.lookup(-0.75,0)).toBeNull();
  expect(mesh.lookup(0,0)?.after).toBe(0);
  expect(mesh.lookup(0,0)?.before).toBeGreaterThan(1);
  const {stats,examples} = mesh.rasterize(FULL_DOMAIN, 128, 128);
  expect(mesh.sample(examples.lost!.x, examples.lost!.y)?.after).toBeNull();
  expect(mesh.sample(examples.gained!.x, examples.gained!.y)?.before).toBeNull();
  expect(stats).toMatchObject({domain: 16384, gained: 4096, lost: 4096, covered: 8192});
  const summary = measure(mesh, 128);
  expect(summary).toMatchObject({domain: 16384, gained: 4096, lost: 4096, common: 8192});
  expect(summary.before.rms).toBeCloseTo(stats.before.rms, 6);
  expect(summary.after.rms).toBeCloseTo(stats.after.rms, 6);
  expect(stats.improved + stats.worse + stats.unchanged).toBe(8192);
  expect(mesh.stats.changedTriangles).toBeNull();
});

test('common topology still rejects a changed clip position', () => {
  const before = vertices([[-1,-1],[1,-1],[0,1]]);
  const after = vertices([[-1,-1],[1,-1],[0,0.9]]);
  expect(() => new MeshPair('TAN', before, after, Uint16Array.of(0,1,2))).toThrow('clip geometry');
});

test('forward polar samples invert accurately at the center and both seam edges', async () => {
  const {project} = await import('./poles.ts');
  for (const code of ['AIT','MOL'] as const) {
    for (const longitude of [-179, 0, 179]) {
      for (const latitude of [-89.99, -85, 85, 89.99]) {
        const [x,y] = project(code, longitude, latitude);
        const [u,v,w] = analyticRay(code,x,y)!;
        expect(Math.atan2(-u,w) * 180 / Math.PI).toBeCloseTo(longitude, 6);
        expect(Math.asin(v) * 180 / Math.PI).toBeCloseTo(latitude, 6);
      }
    }
  }
});

test('the published grids and polar sweeps match the uploaded meshes', async () => {
  const {measurements} = await import('./measure.ts');
  const file = new URL('../../public/checks/projection-mesh/measurements.json', import.meta.url);
  const rows = await measurements(640);
  expect(rows).toEqual(await Bun.file(file).json());
  for (const row of rows) {
    expect(row.common + row.lost + row.gained).toBeLessThanOrEqual(row.domain);
    if (row.code === 'TAN' || row.code === 'STG') {
      expect(row.after).toEqual(row.before);
      expect(row.improved + row.worse + row.lost + row.gained).toBe(0);
    } else {
      expect(row.after.rms).toBeLessThan(row.before.rms);
      expect(row.after.peak).toBeLessThan(row.before.peak);
      expect(row.afterReversals).toBe(0);
    }
    if (!row.sweep) continue;
    for (const {north,south} of row.sweep) {
      for (const cap of [north,south]) {
        expect(cap.common).toBeLessThanOrEqual(Math.min(cap.before,cap.after));
        expect(cap.before + cap.after - cap.common).toBeLessThanOrEqual(180);
        expect(cap.common).toBeGreaterThan(0);
        expect(cap.afterRms!).toBeLessThan(cap.beforeRms!);
      }
    }
  }
}, 15000);

test('ellipse chord gaps exclude the diagonal shared by two triangles', async () => {
  const {chordGap} = await import('./chords.ts');
  // A diamond inscribed in the ellipse. The central diagonal would give
  // a much larger false gap than any of the four boundary chords.
  const points = vertices([[-1,0],[0,-1],[1,0],[0,1]]);
  const indices = Uint16Array.of(0,1,2, 0,2,3);
  const {edges,maxDevicePx} = chordGap(points.buffer, indices.buffer);
  expect(edges).toBe(4);
  expect(maxDevicePx).toBeCloseTo(1600 * (Math.SQRT2 - 1) / Math.sqrt(5), 6);
});

test('reported medians and middle halves match all timed batches', async () => {
  const {validateRecording} = await import('./recording.ts');
  const folder = new URL('../../public/checks/projection-mesh/captures/',import.meta.url);
  const raw = await Bun.file(new URL('timing.json',folder)).json();
  const {timing, protocol} = validateRecording(await Bun.file(new URL('manifest.json',folder)).json());
  function median(data: number[]) {
    const middle = Math.floor(data.length / 2);
    return data.length % 2 ? data[middle] : (data[middle - 1] + data[middle]) / 2;
  }
  function summary(values: number[]) {
    const samples = [...values].sort((a,b) => a - b);
    const half = samples.length / 2;
    return [median(samples.slice(0,half)), median(samples), median(samples.slice(half))];
  }
  for (const code of PROJECTIONS) for (const build of ['before','rim','after'] as const) {
    const samples = raw[code][build];
    const row = timing[code][build];
    expect(samples.switch).toHaveLength(protocol.batches);
    expect(samples.draw).toHaveLength(protocol.drawBatches);
    expect(summary(samples.switch)).toEqual([row.q1Ms, row.medianMs, row.q3Ms]);
    expect(summary(samples.draw)).toEqual([row.drawQ1Ms, row.drawMedianMs, row.drawQ3Ms]);
  }
});
