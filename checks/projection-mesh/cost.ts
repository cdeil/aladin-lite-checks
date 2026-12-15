import {projectionNames, type ProjectionCode} from '../hips-rim/engine.ts';
import oldResults from '../hips-rim/overview-data.json';
import {fetchRecording, type Recording} from './recording.ts';
import type {Measurements} from './measure.ts';
import './cost.css';

export async function fetchReport(folder: URL) {
  const [recording, response] = await Promise.all([
    fetchRecording(new URL('captures/', folder)),
    fetch(new URL('measurements.json', folder)),
  ]);
  if (!response.ok) throw Error('Could not read the error measurements');
  const results: Measurements = await response.json();
  return {recording, results};
}

type Report = Awaited<ReturnType<typeof fetchReport>>;
type Version = 'before' | 'after' | 'rim';
type Metric = 'rms' | 'peak' | 'reversals' | 'switch' | 'draw' | 'buffers' | 'vertices' | 'triangles';
type Table = 'Overview' | 'Accuracy' | 'Geometry' | 'Timing';
const columns: Record<Table, Metric[]> = {
  Overview: ['rms','buffers','switch','draw'],
  Accuracy: ['rms','peak','reversals'],
  Geometry: ['vertices','triangles','buffers'],
  Timing: ['switch','draw'],
};
const labels = {
  rms: 'RMS (°)', peak: 'Peak (°)', reversals: 'Reversals',
  buffers: 'Buffers (KiB)', vertices: 'Vertices', triangles: 'Triangles',
  switch: 'Switch (ms)', draw: 'Draw + read (ms)',
};
const order: ProjectionCode[] = ['AIT','MOL','SIN','ZEA','MER','TAN','STG'];
const num = (value: number) => value.toLocaleString('en', {maximumFractionDigits: 0});
const fmt: Record<Metric, (x: number) => string> = {
  rms: x => x.toFixed(3), peak: x => x.toFixed(3), reversals: num,
  vertices: num, triangles: num, buffers: x => x.toFixed(1), switch: x => x.toFixed(3), draw: x => x.toFixed(3),
};

function values(report: Report, code: ProjectionCode, version: Version, rimOnly: boolean): Record<Metric, number> {
  const {recording, results} = report;
  const row = results.find(item => item.code === code)!;
  const key = version === 'rim' ? 'after' : version;
  const original = oldResults.find(item => item.code === code)![key];
  const measurement = rimOnly ? original : row[key];
  const reversals = rimOnly ? original.reversals
    : version === 'before' ? row.beforeReversals : row.afterReversals;
  const {vertices, triangles, vertexBytes, indexBytes} = recording.mesh[code][version];
  const timings = recording.timing[code][version];
  return {rms: measurement.rms, peak: measurement.peak, reversals, vertices, triangles,
    buffers: (vertexBytes + indexBytes) / 1024, switch: timings.medianMs, draw: timings.drawMedianMs};
}

export function quickStats(report: Report, code: ProjectionCode, version: 'rim' | 'after') {
  const first = values(report, code, 'before', version === 'rim'), last = values(report, code, version, version === 'rim');
  const items: Metric[] = ['rms','buffers','switch','draw'];
  return items.map(key =>
    `<div><dt>${labels[key]}</dt><dd>${fmt[key](first[key])} <span>→</span> ${fmt[key](last[key])}</dd></div>`).join('');
}

function timingRange(recording: Recording, code: ProjectionCode, version: Version, key: Metric) {
  const t = recording.timing[code][version];
  const pair = key === 'draw' ? [t.drawQ1Ms, t.drawQ3Ms] : [t.q1Ms, t.q3Ms];
  return pair.map(fmt.switch).join('–');
}

function selector<T extends string>(choices: readonly T[], active: T, ariaLabel: string, select: (key: T) => void) {
  const menu = document.createElement('div');
  menu.className = 'cost-tabs';
  menu.setAttribute('role','group');
  menu.setAttribute('aria-label', ariaLabel);
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-pressed',String(choice === active));
    button.textContent = choice;
    button.addEventListener('click', () => {
      for (const sibling of menu.children) sibling.setAttribute('aria-pressed',String(sibling === button));
      select(choice);
    });
    menu.append(button);
  }
  return menu;
}

export function renderCost(report: Report, folder: URL, onSelect?: (code: ProjectionCode) => void) {
  const root = document.getElementById('cost')!;
  const {browser, timing, protocol} = report.recording;
  root.innerHTML = `
    <div class="cost-head">
      <div><p class="eyebrow">${protocol.cpu} · WebKit ${browser.version} · ${browser.cssViewport.join(' × ')} · ${browser.devicePixelRatio}×</p>
        <h2>Accuracy and cost</h2></div>
    </div>
    <div class="cost-toolbar"><p><b>Before</b> → <b>With fix</b></p></div>
    <div class="cost-table"></div>
    <p class="cost-caption"></p>
    <details class="cost-detail"><summary>What the timings and sizes include</summary>
      <p>Each switch is a synchronous change from another projection, including the mesh upload. Deferred drawing runs later. Each value is the median of ${protocol.batches} batches of ${protocol.switchesPerBatch} switches after warmup. The Timing tab shows the middle 50% of batches. Averaging calls gives fractional milliseconds despite a ${protocol.clockTickMs} ms timer step.</p>
      <p>Draw + read measures one isolated HiPS draw followed by a one-pixel readback. The timing includes driver and synchronization time for that pixel. Other pixels may still be in flight. Camera controls, tiles and other layers are outside this measurement. Medians use ${protocol.drawBatches} batches of ${protocol.drawsPerBatch} calls. These timings do not predict frame rates.</p>
      <p>Buffers count uploaded vertex and index bytes for a single mesh. Total browser memory, driver allocations and transient build memory are outside that count. Larger triangle counts mean more primitives per draw.</p>
      <p>RMS and sampled peak measure angular error against the analytic inverse on a grid 640 samples wide. Each pair uses only points covered by both meshes. Reversals count the full mesh.</p>
      <a href="${new URL('captures/timing.json',folder)}">Raw timing batches ↗</a>
      <a href="${new URL('captures/manifest.json',folder)}">Capture manifest ↗</a>
      <a href="https://github.com/cdeil/aladin-lite-checks/tree/main/tools/capture">Reproduce the measurements ↗</a>
    </details>`;
  let version: 'after' | 'rim' = 'after';
  let table: Table = 'Overview';
  if (!onSelect) {
    root.querySelector('.cost-head')!.append(selector(['Projection mesh', 'AIT rim only'] as const,
      'Projection mesh', 'Choose a fix', key => {
        version = key === 'Projection mesh' ? 'after' : 'rim';
        show();
      }));
  }
  root.querySelector('.cost-toolbar')!.prepend(selector(Object.keys(columns) as Table[],
    table, 'Compare measurements', key => { table = key; show(); }));

  function show() {
    const rows = order.map(code => ({code, before: values(report, code, 'before', version === 'rim'), after: values(report, code, version, version === 'rim')}));
    const metrics = columns[table];
    const head = metrics.map(key => `<th scope="col">${labels[key]}</th>`).join('');
    const ranges = table === 'Timing';
    const body = rows.map(({code, before, after}) => {
      const target = new URL(version === 'rim' ? '../hips-rim/' : './', folder);
      target.searchParams.set('projection', code);
      target.hash = 'inspect';
      const link = onSelect ? `<button type="button" data-code="${code}">` : `<a href="${target.href}">`;
      const first = `${link}<strong>${code}</strong><span>${projectionNames[code]}</span></${onSelect ? 'button' : 'a'}>`;
      const cells = metrics.map(key => {
        const max = Math.max(1e-10, ...rows.flatMap(row => [row.before[key], row.after[key]]));
        const values = [before[key], after[key]].map((number,i) => {
          const value = fmt[key](number);
          const range = ranges ? `<small>${timingRange(report.recording, code, i ? version : 'before', key)}</small>` : '';
          return `<span class="cost-value" style="--width:${100 * number / max}%">${value}${range}</span>`;
        });
        return `<td><div class="cost-pair">${values.join('<span class="cost-arrow">→</span>')}</div></td>`;
      }).join('');
      return `<tr><th scope="row">${first}${ranges ? `<small>from ${timing[code].from}</small>` : ''}</th>${cells}</tr>`;
    }).join('');
    const host = root.querySelector('.cost-table')!;
    host.innerHTML = `<table data-view="${table}"><thead><tr><th scope="col">Map</th>${head}</tr></thead><tbody>${body}</tbody></table>`;
    if (onSelect) for (const button of host.querySelectorAll<HTMLButtonElement>('[data-code]')) {
      button.addEventListener('click', () => onSelect(button.dataset.code as ProjectionCode));
    }
    const caption = {
      Overview: 'Median timings from the test machine. Buffers count WebGL uploads. Bars share a scale within each column.',
      Geometry: 'Each mesh uses 20 bytes per vertex and 6 bytes per triangle. Buffer sizes exclude textures and temporary allocations.',
      Accuracy: 'Common samples on a 640-wide grid. Reversals count the full mesh. Select a map to inspect the center and rim separately.',
      Timing: 'Median time per operation, with the 25th–75th percentile range underneath. Small differences can be noise.',
    };
    const center = version === 'after' && (table === 'Overview' || table === 'Accuracy')
      ? ' SIN and ZEA trade a small increase in central error for lower rim error.' : '';
    root.querySelector('.cost-caption')!.textContent = caption[table] + center;
  }
  show();
}
