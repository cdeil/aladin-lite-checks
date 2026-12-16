import {test, expect} from 'bun:test';
import {stats} from '../render-cost/model.ts';
import {runs} from './timing.ts';
import data from './recording.json';
import replay from './timings.json';

test('the replay matches both protocols and retains every batch in both sizes', () => {
  expect(replay.revisions).toEqual(data.revisions);
  expect(replay.viewer).toEqual(data.viewer);
  expect(replay.protocol).toEqual(data.protocol);
  expect(replay.methods).toEqual(['stock', 'shared', 'inverse']);
  expect(replay.samples).toHaveLength(data.projections.length * 2);
  const batches = data.protocol.drawBatches * data.protocol.order.length;
  for (const p of data.projections) {
    for (const [size, key] of [['3200 × 1900','big'], ['640 × 380', 'small']] as const) {
      const sample = replay.samples.find(s => s.code === p.code && s.size === size)!;
      expect(sample.values).toHaveLength(3);
      for (const [k,row] of p.stats.entries()) {
        expect(sample.values[k]).toHaveLength(batches);
        expect(row[`${key}Ms`]).toHaveLength(batches);
        const {lo,mid,hi} = stats(row[`${key}Ms`]);
        expect(row[key]).toEqual({q1:lo, median:mid, q3:hi});
      }
    }
  }
  const ait = runs('AIT','3200 × 1900');
  expect(ait.map(run => run.map(s => Math.round(s.mid)))).toEqual([[531,594,500], [438,500,688]]);
});

test('angular errors and coverage use each method’s own valid samples', () => {
  for (const p of data.projections) {
    const [base,rim,inverse] = p.stats;
    expect(inverse.missing + inverse.extra).toBe(0);
    expect(inverse.rms).toBeLessThan(Math.min(base.rms, rim.rms));
    expect(inverse.bytes).toBe(66);
    expect(p.stats.every(s => s.bins.length === 50 && s.bins.every(d => d > 0))).toBe(true);
  }
  const control = data.samples.find(sample => sample.id === 'control')!;
  expect(Math.hypot(control.x, control.y).toFixed(4)).toBe('0.9734');
  expect(control.title).toBe('Rim control');
});
