import {stats} from '../render-cost/model.ts';
import data from './recording.json';
import replay from './timings.json';

export function runs(code: string, size: string) {
  const projection = data.projections.find(p => p.code === code)!;
  const repeated = replay.samples.find(s => s.code === code && s.size === size)!;
  const original = projection.stats.map(row => size === '3200 × 1900' ? row.bigMs : row.smallMs);
  return [original, repeated.values].map(series => series.map(samples => {
    const {lo, mid, hi} = stats(samples);
    return {lo: lo * 1000, mid: mid * 1000, hi: hi * 1000};
  }));
}

export function startTiming(variants: string[]) {
  const projection = document.querySelector<HTMLSelectElement>('#projection')!;
  const size = document.querySelector<HTMLSelectElement>('#size')!;
  for (const {code} of data.projections) projection.add(new Option(code, code));
  function display() {
    const values = runs(projection.value, size.value);
    const limit = 100 * Math.ceil(Math.max(...values.flat().map(item => item.hi)) / 100);
    const pct = (n: number) => 100 * n / limit + '%';
    document.querySelector('#runs')!.innerHTML = values.map((run, i) => `
      <div>
        <h3>${i ? 'Independent replay' : 'First run'} <span>0–${limit} µs</span></h3>
        ${run.map(({lo, mid, hi}, k) => `
          <div class="interval">
            <span>${variants[k]}</span>
            <div class="track" aria-hidden="true">
              <i style="left:${pct(lo)}; width:${pct(hi-lo)}"></i>
              <b style="left:${pct(mid)}"></b>
            </div>
            <strong>${Math.round(mid)} µs<small>${Math.round(lo)}–${Math.round(hi)}</small></strong>
          </div>`).join('')}
      </div>`).join('');
  }
  projection.onchange = size.onchange = display;
  return (code: string) => {
    projection.value = code;
    display();
  };
}
