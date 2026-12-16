import {methods, names, paired, paths, stats, times} from './model.ts';
import type {Api, Clock, Dataset, Geometry, Kind, Timing, Work} from './model.ts';
import {showEnergy} from './energy.ts';

const id = (key: string) => document.getElementById(key)!;
const select = (key: string) => id(key) as HTMLSelectElement;
const sky = id('sky') as HTMLImageElement;
sky.src = new URL('./sky.png', document.baseURI).href;
const query = new URLSearchParams(location.search);
const choice = (group: string) =>
  id(group).querySelector<HTMLButtonElement>('[aria-pressed=true]')!.dataset.value!;
const us = (v: number) => v.toFixed(1);
const ratio = (a: number[], b: number[]) => {
  const relative = paired(a, b);
  return relative ? relative.mid.toFixed(2) + '×' : 'below resolution';
};

function chart(dataset: Dataset) {
  const geometry = select('path').value as Geometry;
  const kind = select('layers').value as Kind;
  const clock = choice('clock') as Clock;
  const width = Number(choice('size'));
  const groups = times(dataset.timing, kind, width);
  const aligned = kind === 'aligned';
  const works: Work[] = aligned ? ['four', 'fused'] : ['one', 'four'];
  const labels = aligned ? ['4 draws', '1 fused'] : ['1 layer', '4 layers'];
  const sample = (g: Timing, api: Api, i: number) => {
    const values = g.paths[geometry][works[i]]![api][clock];
    if (values.length !== (g.batch === 6 ? 6 : 4)) throw new Error('Unexpected sample count');
    return values;
  };
  const max = Math.max(
    ...groups.flatMap((g) => methods.flatMap((a) => works.map((_, i) => stats(sample(g, a, i)).hi)))
  );
  const scale = Math.max(50, Math.ceil(max / 50) * 50);
  function bar(values: number[], i: number) {
    const {lo, mid, hi} = stats(values);
    const pct = (v: number) => (v / scale) * 100 + '%';
    return `<div class="bar-row tone-${i}">
      <span>${labels[i]}</span>
      <span class="track" aria-hidden="true">
        <i style="width:${pct(mid)}"></i><b style="left:${pct(lo)};width:${pct(hi - lo)}"></b>
      </span>
      <strong>${us(mid)}<span class="visually-hidden"> µs, middle half ${us(lo)} to ${us(hi)} µs</span></strong>
    </div>`;
  }
  const chip = (g: Timing) => (g.chip === 'm5' ? 'Apple M5 Pro' : 'RTX 4060 Ti');
  function card(g: Timing) {
    const group = methods
      .map((api) => {
        const first = sample(g, api, 0),
          second = sample(g, api, 1);
        const r = paired(second, first);
        const percent = r ? (r.mid - 1) * 100 : null;
        const label =
          percent === null
            ? 'below resolution'
            : !aligned
              ? ratio(second, first) + ' time'
              : Math.abs(percent) < 0.05
                ? '≈ 0%'
                : (percent < 0 ? '−' : '+') + Math.abs(percent).toFixed(1) + '%';
        return `<div class="series"><h4>${names[api]} <span>${label}</span></h4>
        ${bar(first, 0)}${bar(second, 1)}</div>`;
      })
      .join('');
    const comparison = labels
      .map(
        (label, i) => `<span>${label} <b>${ratio(sample(g, 'gpu', i), sample(g, 'gl', i))}</b></span>`
      )
      .join('');
    return `<article class="chart">
      <h3>${chip(g)} <span>${g.batch} frames</span></h3>${group}
      <div class="ratios"><strong>WebGPU / WebGL2</strong>${comparison}</div>
    </article>`;
  }
  function distribution(g: Timing) {
    function row(name: string, values: number[]) {
      const s = stats(values);
      return `<tr><th scope="row">${name}</th><td>${us(s.mid)}</td><td>${us(s.lo)}–${us(s.hi)}</td></tr>`;
    }
    const cells = methods
      .map((api) =>
        labels.map((label, i) => row(names[api] + ' · ' + label, sample(g, api, i))).join('')
      )
      .join('');
    const sync = methods.map((api) => row(names[api] + ' · read', g.sync[api])).join('');
    const comparisons = labels
      .map((label, i) => {
        const s = paired(sample(g, 'gpu', i), sample(g, 'gl', i));
        return s
          ? `<tr><th scope="row">Ratio · ${label}</th><td>${s.mid.toFixed(2)}×</td><td>${s.lo.toFixed(2)}–${s.hi.toFixed(2)}</td></tr>`
          : '';
      })
      .join('');
    return `<table><caption>${chip(g)} · ${g.batch} frames</caption>
      <thead><tr><th>Metric</th><th>Median</th><th>Q1–Q3</th></tr></thead>
      <tbody>${cells}${sync}${comparisons}</tbody></table>`;
  }
  id('timing-chart').innerHTML = groups.map(card).join('');
  id('timing-status').textContent =
    (clock === 'wall'
      ? 'Wall time includes one pixel read per batch. '
      : 'GPU timers exclude readback. WebGPU timestamps advanced in 65.536 µs steps per batch. ') +
    (aligned
      ? 'Each method samples four maps at the same coordinates.'
      : 'Compare one layer with four differently rotated layers. Each layer needs its own draw.');
  const rtx = groups.find((g) => g.chip === 'rtx' && g.batch === 6)!;
  const readMs = stats(rtx.sync.gpu).mid / 1000;
  id('readback').textContent =
    aligned && clock === 'wall'
      ? `On the RTX, a WebGPU read alone took ${readMs.toFixed(2)} ms. Six fused frames including one read took ${((6 * stats(sample(rtx, 'gpu', 1)).mid) / 1000).toFixed(2)} ms.`
      : '';
  id('announcement').textContent =
    paths[geometry] +
    ', ' +
    width +
    ' pixels wide. ' +
    groups
      .map(
        (g) =>
          chip(g) +
          ', ' +
          g.batch +
          ' frames. ' +
          methods
            .map(
              (api) =>
                names[api] +
                ' ' +
                labels
                  .map((label, i) => label + ' ' + us(stats(sample(g, api, i)).mid) + ' microseconds')
                  .join(', ')
            )
            .join('. ')
      )
      .join('. ');
  id('timing-note').innerHTML = `Bars show median frame time on a common 0–${scale} µs scale.
    <span class="key-cap" aria-hidden="true"></span> marks the middle 50%. Lower is faster.
    Changes and ratios are medians of paired comparisons.${groups.length === 2 ? ' The 24-frame control is available at 3200 × 1600 with nearest sampling.' : ''}`;
  id('distributions').innerHTML =
    groups.map(distribution).join('') +
    `<p class="fineprint">Times are in µs per frame, or per single pixel read with no draw. Ratios divide WebGPU by WebGL2.
     The read cost is never subtracted. Six-frame batches have six session pairs, 24-frame batches have four.
     Q1–Q3 spans the middle 50% of session medians.</p>`;
  id('spread').hidden = false;
}

function precision({quality, browser}: Dataset) {
  const rows = Object.entries(paths).map(([geometry, label]) => {
    const rays = quality.filter((r) => r.mode === geometry).flatMap((r) => r.rays);
    if (rays.length !== 4) throw new Error('Missing precision checks');
    const worst = (key: 'rim' | 'cap' | 'missed') => Math.max(...rays.map((r) => r[key]));
    const angle = (v: number) => (v * 60).toPrecision(3);
    return `<tr><th scope="row">${label}</th><td>${angle(worst('rim'))}</td><td>${angle(worst('cap'))}</td><td>${worst('missed')}</td></tr>`;
  });
  const same = quality.flatMap((r) => [r.gl, r.gpu]);
  const cross = quality.flatMap((r) => [r.crossSingle, r.crossMulti]);
  if ([...same, ...cross].some((r) => r.mask !== 0)) throw new Error('Different masks');
  id('quality-note').innerHTML = `With aligned inputs, the two draw paths covered the same pixels.
    <strong>Fusion changed any RGB channel by at most ${Math.max(...same.map((x) => x.peak))}/255.</strong>
    Switching APIs changed a channel by up to ${Math.max(...cross.map((x) => x.peak))}/255.
    <span>Geometry matters more for position. We compared covered directions against the exact Hammer inverse near the rim
    (outer 6% of radius) and poles (within 5°).</span>`;
  id('errors').innerHTML = rows.join('');
  id('precision').hidden = false;
  id('platform').textContent =
    'Chromium ' +
    browser +
    ' ran headless on Apple silicon with Metal and on Linux with Vulkan. The WebGL2 renderer uses ANGLE. Each API ran first in half the session pairs. The seeded workload shuffle is uneven, so small gaps may depend on order.';
}

function showTimes(dataset: Dataset) {
  function change() {
    chart(dataset);
    for (const [k, v] of [
      ['path', select('path').value],
      ['layers', select('layers').value],
      ['clock', choice('clock')],
      ['size', choice('size')],
    ])
      query.set(k, v);
    history.replaceState(null, '', '?' + query + location.hash);
  }
  for (const key of ['path', 'layers']) {
    const field = select(key);
    if ([...field.options].some((o) => o.value === query.get(key))) field.value = query.get(key)!;
    field.addEventListener('change', change);
  }
  for (const key of ['clock', 'size']) {
    const buttons = Array.from(id(key).querySelectorAll('button'));
    function activate(selected: HTMLButtonElement) {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === selected));
    }
    for (const b of buttons) {
      if (b.dataset.value === query.get(key)) activate(b);
      b.addEventListener('click', () => {
        activate(b);
        change();
      });
    }
  }
  chart(dataset);
  precision(dataset);
}

async function load<T>(file: string, status: string, render: (data: T) => void) {
  try {
    const res = await fetch('./' + file + '.json');
    if (!res.ok) throw new Error(file);
    render(await res.json());
  } catch {
    const button = document.createElement('button');
    button.textContent = 'Retry';
    button.onclick = () => location.reload();
    id(status).replaceChildren('Measurements unavailable. ', button);
  }
}
// Native fragment navigation can run before the timing charts reveal the
// precision section or before both charts reach their final heights.
const fragment = location.hash;
const records = Promise.allSettled([
  load('timing', 'timing-status', showTimes),
  load('energy', 'energy-status', showEnergy),
]);
if (['#precision', '#energy', '#method'].includes(fragment)) {
  const jump = new AbortController();
  // A scroll event alone can be the browser's own initial fragment jump.
  for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown', 'hashchange', 'pagehide']) {
    window.addEventListener(event, () => jump.abort(), {passive: true, signal: jump.signal});
  }
  void records.then(() => {
    const target = id(fragment.slice(1));
    if (!jump.signal.aborted && location.hash === fragment && !target.hidden) target.scrollIntoView();
    jump.abort();
  });
}
