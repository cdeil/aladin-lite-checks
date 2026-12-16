import {expect, test} from 'bun:test';
import {energyPairs, methods, paired, paths, stats, times} from './model.ts';
import type {Dataset, Energy, Geometry, Work} from './model.ts';

const recording = (name: string) =>
  Bun.file(new URL('../../public/checks/render-cost/' + name + '.json', import.meta.url)).json();
const measures: Dataset = await recording('timing');
const energy: Energy = await recording('energy');

test('compare matched sessions before summarizing, suppress unresolved ratios', () => {
  expect(stats([4, 3, 1, 2])).toEqual({lo: 1.75, mid: 2.5, hi: 3.25});
  expect(paired([4, 5, 12], [8, 5, 4])?.mid).toBe(1);
  expect(paired([1, 0], [1, 1])).toBeNull();
  expect(paired([2, 4], [1, 0])).toBeNull();
  expect(() => paired([1, 2], [1])).toThrow();
  expect(() => stats([1, NaN])).toThrow();
});

test('both chips and both timers have complete samples for each supported setting', () => {
  for (const kind of ['aligned', 'nearest', 'linear'] as const) {
    for (const width of [1280, 3200]) {
      const groups = times(measures.timing, kind, width);
      expect(groups.length).toBe(width === 3200 && kind !== 'linear' ? 3 : 2);
      for (const group of groups) {
        const n = group.batch === 24 ? 4 : 6;
        for (const api of methods) {
          expect(group.sync[api]).toHaveLength(n);
          for (const key of Object.keys(paths)) {
            const path = group.paths[key as Geometry];
            const series: Work[] = kind === 'aligned' ? ['four', 'fused'] : ['four', 'one'];
            expect(Object.keys(path)).toEqual(series);
            for (const w of series) {
              for (const values of Object.values(path[w]![api])) {
                expect(values).toHaveLength(n);
                expect(stats(values).mid).toBeGreaterThan(0);
              }
            }
          }
        }
      }
    }
  }
});

test('aligned colors stay within one code, independent direction errors preserve missed pixels', () => {
  expect(measures.quality).toHaveLength(6);
  for (const row of measures.quality) {
    expect(row.domain).toBe(643432);
    for (const api of methods) {
      expect(row[api].mask).toBe(0);
      expect(row[api].peak).toBeLessThanOrEqual(1);
    }
    for (const ray of row.rays) {
      expect(ray.missed).toBe({base: 96, shared: 84, analytic: 0}[row.mode]);
      expect(ray.extra).toBe(0);
    }
  }
});

test('all 64 gross energy intervals are paired by block, including the failed idle control', () => {
  const {paced, sustained} = energy;
  for (const [run, expected] of [
    [sustained, [0.634, 0.62]],
    [paced, [1.015, 1.014]],
  ] as const) {
    for (const [i, api] of methods.entries()) {
      const values = energyPairs(run, api);
      expect(values.ratios).toHaveLength(8);
      expect(stats(values.ratios).mid).toBeCloseTo(expected[i], 3);
    }
    const reordered = structuredClone(run);
    reordered.trials.reverse();
    expect(() => energyPairs(reordered, 'gl')).toThrow();
  }
  expect(paced.idle[2].settling).toBe(4);
  expect(Math.abs(paced.idle[2].watts / paced.idle[2].sensor - 1)).toBeGreaterThan(0.05);
  expect(paced.late).toBe(0);
  expect(sustained.powerCapSamples).toBe(508);
});
