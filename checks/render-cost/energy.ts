import {energyPairs, methods, names, stats} from './model.ts';
import type {Api, Energy, EnergyRun} from './model.ts';

const id = (key: string) => document.getElementById(key)!;
const phases = ['sustained', 'paced'] as const;
const title = {sustained: 'Sustained', paced: '60 Hz'};
const amount = (v: number) => v.toFixed(2);
const pct = (v: number) => (v < 0 ? '−' : '+') + Math.abs(v * 100).toFixed(1) + '%';

export function showEnergy(data: Energy) {
  const {sustained, paced} = data;
  if (sustained.frames !== 24576 || paced.frames !== 480) throw new Error('Unmatched intervals');
  const all = phases.flatMap((k) => methods.flatMap((a) => energyPairs(data[k], a).ratios));
  const min = Math.min(-50, Math.floor((Math.min(...all) - 1) * 10) * 10);
  const max = Math.max(10, Math.ceil((Math.max(...all) - 1) * 10) * 10);
  const position = (delta: number) => ((delta - min) * 100) / (max - min) + '%';
  function slope(run: EnergyRun, api: Api) {
    const {four, fused, ratios, change} = energyPairs(run, api);
    const dots = ratios
      .map(
        (x, i) => `<i class="${i < 4 ? 'first' : 'second'}"
      style="left:${position((x - 1) * 100)};top:${5 + i * 4}px" title="Block ${i + 1} · ${pct(x - 1)}"></i>`
      )
      .join('');
    return `<div class="slope">
      <b>${names[api]}</b>
      <span class="millijoules"><span>${amount(stats(four).mid)}</span> → <span>${amount(stats(fused).mid)}</span></span>
      <div class="points" aria-hidden="true">${dots}</div>
      <strong>${pct(change)}</strong></div>`;
  }
  function blockTable(phase: (typeof phases)[number]) {
    const gl = energyPairs(data[phase], 'gl'),
      gpu = energyPairs(data[phase], 'gpu');
    const rows = gl.four.map(
      (v, i) =>
        `<tr><th scope="row">${i + 1}</th>${[v, gl.fused[i], gpu.four[i], gpu.fused[i]]
          .map((x) => `<td>${amount(x)}</td>`)
          .join('')}</tr>`
    );
    return `<table><caption>${title[phase]} · mJ per frame</caption>
      <thead><tr><th rowspan="2" scope="col">Block</th><th colspan="2" scope="colgroup">WebGL2</th><th colspan="2" scope="colgroup">WebGPU</th></tr>
      <tr><th>Four</th><th>One</th><th>Four</th><th>One</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table>`;
  }
  const axes = `<div class="axis"><span>${min}%</span><span>0%</span><span>+${max}%</span></div>`;
  id('energy-chart').style.setProperty('--zero', position(0));
  id('energy-chart').innerHTML = `<div class="chart-key"><span>Four draws → one · mJ/frame</span>
      <span><i class="first"></i>Launch 1 <i class="second"></i>Launch 2</span></div>
    ${phases
      .map(
        (k) => `<div class="phase"><h3>${title[k]}</h3>
      <div>${methods.map((api) => slope(data[k], api)).join('')}</div></div>`
      )
      .join('')}${axes}`;
  id('energy-status').textContent =
    'The board used less energy per frame at full load. At 60 scheduled frames per second the difference was under 2% at the median. Each dot compares a matched pair of intervals.';
  const idle = paced.idle.slice(2);
  const mismatch = Math.abs(idle[0].watts / idle[0].sensor - 1);
  id('energy-notes').innerHTML = `<p><strong>Sustained · Power limit active</strong>
    The card hit its 165 W cap in all ${sustained.powerCapSamples} four-draw samples. The fused runs had a different clock limit. The result applies to this board under its default policy.</p>
    <p><strong>60 Hz · Idle check failed</strong>
    A 4% external load appeared briefly before the second idle test. Idle power changed from ${amount(idle[0].watts)} to ${amount(idle[1].watts)} W.
    The initial counter and sensor differed by ${(mismatch * 100).toFixed(1)}%. No reliable energy saving emerged.</p>`;
  id('blocks').innerHTML =
    phases.map(blockTable).join('') +
    `<p class="fineprint">The NVML counter includes board idle demand. Divide the measured millijoules by
    ${sustained.frames.toLocaleString('en-US')} completed frames at full load or ${paced.frames} at 60 Hz.
    Each paced frame left a sample on the GPU. We read all samples together at the end.
    Paired changes use each block’s ratio before taking the median. Both launches share one card.
    CPU and display energy are outside the measurement.</p>`;
  id('intervals').hidden = false;
}
