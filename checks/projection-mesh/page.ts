import {startViewer} from '../hips-rim/viewer.ts';
import {fetchReport, quickStats, renderCost} from './cost.ts';
import type {Measurements} from './measure.ts';
import {readPair} from './recording.ts';

function renderSweeps(results: Measurements) {
  const sweeps = document.querySelector<HTMLElement>('.arcs')!;
  const rms = (value: number | null) => value === null ? '—' : value.toFixed(3);
  const number = (value: number) => value.toLocaleString('en');
  for (const {code, sweep, chords} of results) {
    if (!sweep) continue;
    const prefix = code === 'AIT' ? 'polar' : 'mol';
    const rows = sweep.map(({latitude, north, south}) => {
      const row = (arc: typeof north) => {
        const {before, after, beforeRms, afterRms, common} = arc;
        return `<td>
          <div class="coverages">
            <span style="--width:${before / 1.8}%">${number(before)}</span>
            <span style="--width:${after / 1.8}%">${number(after)}</span>
          </div>
        </td><td><span>${rms(beforeRms)}</span><span>${rms(afterRms)}</span></td><td>${number(common)}</td>`;
      };
      return `<tr><th scope="row">${latitude}°</th>${row(north)}${row(south)}</tr>`;
    });
    const pane = document.createElement('div');
    pane.innerHTML = `
      <div class="pole-head"><h3>${code}</h3>
        <a href="?case=${prefix}-north">North crop ↗</a>
        <a href="?case=${prefix}-south">South crop ↗</a>
      </div>
      <table aria-label="${code} high latitude samples">
        <thead>
          <tr><th scope="col">|Lat|</th><th colspan="3" scope="colgroup">North</th><th colspan="3" scope="colgroup">South</th></tr>
          <tr><th></th>${'<th scope="col">Seen</th><th scope="col">RMS °</th><th scope="col">Both</th>'.repeat(2)}</tr>
        </thead>
        <tbody>${rows.join('')}</tbody>
      </table>
      <p class="fineprint">Largest rim gap with the fix · ${chords!.maxDevicePx.toFixed(3)} device px at 3200 × 1600</p>`;
    sweeps.append(pane);
  }
  const key = document.createElement('p');
  key.className = 'pole-key';
  key.innerHTML = '<span>Before</span> above <span>With fix</span> · Seen = points covered out of 180 · Both = points used for RMS';
  sweeps.before(key);
}

async function start() {
  const root = new URL('./', document.baseURI);
  const folder = new URL('captures/', root);
  const report = await fetchReport(root);
  const {recording, results} = report;
  const {before, after} = recording.revisions;
  document.getElementById('versions')!.innerHTML = `
    <a href="https://github.com/cds-astro/aladin-lite/commit/${before}">Before <code>${before.slice(0,7)}</code></a>
    <a href="https://github.com/cdeil/aladin-lite/commit/${after}">With fix <code>${after.slice(0,7)}</code></a>
    <a class="compare-link" href="https://github.com/cds-astro/aladin-lite/compare/${before}...cdeil:aladin-lite:${after}">Compare code ↗</a>`;
  const quick = document.getElementById('quick')!;
  const bands = document.createElement('p');
  bands.className = 'fineprint';
  bands.id = 'bands';
  document.getElementById('viewer')!.before(bands);
  const ready = startViewer({
    folder, cases: recording.cases, defaultCase: 'polar-south',
    revisions: recording.revisions, compareGeometry: true,
    load: code => readPair(recording.mesh, code, async path => {
      const response = await fetch(new URL(path, folder));
      if (!response.ok) throw Error(`Could not load ${code} mesh`);
      return response.arrayBuffer();
    }),
    label: capture => capture.title.replace(/^[A-Z]{3} /, ''),
    description: capture => {
      const same = recording.cases.find(item => item.id === capture.id)!;
      const rim = same.pixelMetrics.rim.centroidErrorDevicePx;
      if (capture.id.startsWith('polar-') && rim !== null) {
        return `The earlier AIT-only fix left this source ${rim.toFixed(1)} px off target. The brackets mark its expected position.`;
      }
      if (capture.pixelMetrics.pixelsIdentical) return 'This projection uses the same mesh in both builds.';
      if (capture.id === 'control') return capture.description;
      if (capture.id === 'rim-north-west') return 'The faint red signal falls below half brightness in the original crop.';
      return `The brackets mark the expected source position. Both crops are ${capture.width} × ${capture.height} device pixels.`;
    },
    onProjection(code) {
      quick.innerHTML = quickStats(report, code, 'after');
      const area = results.find(item => item.code === code)!;
      bands.hidden = !area.bands;
      if (area.bands) {
        const {center, rim} = area.bands;
        const values = (part: typeof center) => `${part.before.rms.toFixed(5)}° → ${part.after.rms.toFixed(5)}°`;
        const note = center.after.rms > center.before.rms ? ' Higher error at the center.' : '';
        bands.textContent = `RMS · Center (r < 0.5) ${values(center)} · Rim (r ≥ 0.94) ${values(rim)}.${note}`;
      }
      const summary = document.getElementById('polar-summary')!;
      summary.hidden = !area.caps;
      if (area.caps) {
        const {north, south} = area.caps;
        const pair = (cap: typeof north) => `${cap.before.rms.toFixed(3)}° → ${cap.after.rms.toFixed(3)}°`;
        summary.innerHTML = `RMS within 5° of each pole · North ${pair(north)} · South ${pair(south)} · <a class="text-link" href="#poles">Check finer coverage ↓</a>`;
      }
    },
  });
  document.getElementById('projections')!.after(quick);
  document.getElementById('coverage-note')!.after(bands);
  renderSweeps(results);
  renderCost(report, root, code => {
    const button = document.querySelector<HTMLButtonElement>(`[data-projection="${code}"]`)!;
    button.click();
    button.focus({preventScroll: true});
    document.getElementById('viewer')!.scrollIntoView();
  });
  await ready;
  if (['#cost','#poles'].includes(location.hash)) {
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
}

start().catch(() => {
  document.getElementById('viewer')!.textContent = 'Could not load the measurements. Reload to try again.';
});
