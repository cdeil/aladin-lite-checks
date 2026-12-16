export const paths = {shared: 'Shared mesh', base: 'Original mesh', analytic: 'Per-pixel inverse'};
export type Geometry = keyof typeof paths;
export const methods = ['gl', 'gpu'] as const;
export type Api = (typeof methods)[number];
export const names = {gl: 'WebGL2', gpu: 'WebGPU'};
export type Clock = 'wall' | 'timer';
export type Chip = 'rtx' | 'm5';
export type Kind = 'aligned' | 'nearest' | 'linear';
export type Work = 'one' | 'four' | 'fused';
export type Timing = {
  chip: Chip;
  batch: 6 | 24;
  width: 1280 | 3200;
  kind: Kind;
  sync: Record<Api, number[]>;
  paths: Record<Geometry, Partial<Record<Work, Record<Api, Record<Clock, number[]>>>>>;
};
type Colour = {peak: number; mask: number};
export type Quality = {
  mode: Geometry;
  chip: Chip;
  domain: number;
  rays: {api: Api; rim: number; cap: number; missed: number; extra: number}[];
} & Record<Api | 'crossSingle' | 'crossMulti', Colour>;
export type Dataset = {browser: string; timing: Timing[]; quality: Quality[]};

export function stats(samples: number[]) {
  if (!samples.length || !samples.every((x) => Number.isFinite(x) && x >= 0))
    throw new Error('Bad sample');
  const v = [...samples].sort((a, b) => a - b);
  function percentile(p: number) {
    const i = p * (v.length - 1);
    return v[Math.floor(i)] * (1 - (i % 1)) + v[Math.ceil(i)] * (i % 1);
  }
  return {lo: percentile(0.25), mid: percentile(0.5), hi: percentile(0.75)};
}

export function paired(a: number[], b: number[]) {
  if (a.length !== b.length) throw new Error('Unmatched sessions');
  // A zero timer median is below resolution. Never turn it into a speedup.
  if (!a.every((v) => v > 0) || !b.every((v) => v > 0)) return null;
  return stats(a.map((x, i) => x / b[i]));
}

export function times(data: Timing[], kind: Kind, width: number) {
  const groups = data.filter((x) => x.width === width && x.kind === kind);
  const keys = groups.map((x) => x.chip + '-' + x.batch).join('/');
  const long = width === 3200 && kind !== 'linear';
  if (keys !== (long ? 'm5-6/rtx-6/rtx-24' : 'm5-6/rtx-6')) throw new Error('Incomplete timing data');
  return groups;
}

export type Code = 'A' | 'B' | 'C' | 'D';
type Trial = {block: number; code: Code; ms: number; mj: number; watts: number};
export type EnergyRun = {
  frames: number;
  trials: Trial[];
  idle: {watts: number; sensor: number; settling: number}[];
  late: number;
  powerCapSamples: number;
  samples: number;
};
export type Energy = Record<'sustained' | 'paced', EnergyRun>;

export function energyPairs(run: EnergyRun, api: Api) {
  const {frames, trials} = run;
  const order = ['ABDC', 'BCAD', 'CDBA', 'DACB'];
  const both = [...order, ...order.slice().reverse()].join('');
  if (
    trials.length !== 32 ||
    trials.some(
      ({block, code, mj, ms}, i) =>
        block !== Math.floor(i / 4) + 1 ||
        code !== both[i] ||
        !Number.isInteger(mj) ||
        mj <= 0 ||
        !(ms > 0)
    )
  )
    throw new Error('Incomplete or unpaired board intervals');
  const series = (code: Code) => trials.filter((t) => t.code === code).map((t) => t.mj / frames);
  const four = series(api === 'gl' ? 'A' : 'C');
  const fused = series(api === 'gl' ? 'B' : 'D');
  const ratios = fused.map((x, i) => x / four[i]);
  return {four, fused, ratios, change: stats(ratios).mid - 1};
}
