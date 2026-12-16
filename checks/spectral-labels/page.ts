import {fetchSpectra, shift} from './recording.ts';

const folder = new URL('./captures/', document.baseURI);
const fixedFolder = new URL('after/',folder);
const status = document.getElementById('status')!;
const units = {
  frequency: {title: 'Frequency', factor: 1e-6, symbol: 'MHz', decimals: 3},
  wavelength: {title: 'Wavelength', factor: 1e3, symbol: 'mm', decimals: 3},
  velocity: {title: 'Radio velocity', factor: 1e-3, symbol: 'km/s', decimals: 0},
};

async function start() {
  const [before, after] = await Promise.all([fetchSpectra(folder),fetchSpectra(fixedFolder)]);
  const {revision, browser, spectralOrder, cases, restFrequencyHz} = before;
  const source = document.querySelector<HTMLAnchorElement>('#revision')!;
  source.href = 'https://github.com/cds-astro/aladin-lite/commit/' + revision;
  source.textContent = 'Before · ' + revision.slice(0,7) + ' ↗';
  const fix = document.querySelector<HTMLAnchorElement>('#fix')!;
  fix.href = 'https://github.com/cdeil/aladin-lite/compare/' + revision + '...' + after.revision;
  fix.textContent = 'Fix · ' + after.revision.slice(0,7) + ' ↗';
  const score = (data: typeof before) => {
    const all = data.cases.flatMap(view => view.channels);
    return all.filter(row => shift(row,data.spectralOrder) === 0).length + '/' + all.length;
  };
  document.getElementById('score')!.innerHTML =
    `Matching labels <strong>${score(before)}</strong> → <strong>${score(after)}</strong> across all three samples`;
  const params = new URLSearchParams(location.search);
  let sample = cases[0].channels.find(row => row.cell === Number(params.get('cell')))?.cell ?? 247;
  let active = cases.find(view => view.id === params.get('view')) ?? cases[1];
  const channels = document.getElementById('channels')!;
  const comparisons = document.getElementById('comparisons')!;
  const screenshot = document.getElementById('recorded')!;
  const entries = cases.map(view => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.view = view.id;
    button.addEventListener('click', () => {active = view; update();});
    comparisons.append(button);
    const fixed = after.cases.find(item => item.id === view.id)!;
    return {view,button,fixed};
  });
  for (const cell of cases[0].channels) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.cell = String(cell.cell);
    button.innerHTML = `<span>Cell ${cell.cell}</span><strong>Value ${cell.value}</strong>
      <span class="amplitude" style="--level:${100 * cell.value / 34}%"></span>`;
    button.addEventListener('click', () => {sample = cell.cell; update();});
    channels.append(button);
  }

  function update(save = true) {
    if (save) history.replaceState(null, '', `?cell=${sample}&view=${active.id}`);
    for (const button of channels.querySelectorAll('button')) {
      button.setAttribute('aria-pressed',String(Number(button.dataset.cell) === sample));
    }
    for (const {view,button,fixed} of entries) {
      const row = view.channels.find(channel => channel.cell === sample)!;
      const corrected = fixed.channels.find(channel => channel.cell === sample)!;
      const unit = units[view.unit];
      const offset = shift(row,spectralOrder);
      const measured = (hz: number) => view.unit === 'frequency' ? hz
        : view.unit === 'wavelength' ? 299792458 / hz
        : 299792458 * (1 - hz / restFrequencyHz);
      const print = (x: number) => (x * unit.factor).toFixed(unit.decimals).replace('-', '−');
      const reading = (hz: number, delta: number, className: string) =>
        `<span data-match="${delta === 0}">${print(measured(hz))}<span class="${className}">${String(delta).replace('-', '−')}<small>${Math.abs(delta) === 1 ? 'cell' : 'cells'}</small></span></span>`;
      button.setAttribute('aria-pressed',String(view === active));
      button.innerHTML = `
        <span><b>${unit.title}</b><small>Center ${view.centerCell}</small></span>
        <span>${print(row.expected)}<small>${unit.symbol}</small></span>
        ${reading(row.labelHz, offset, 'shift')}
        ${reading(corrected.labelHz, shift(corrected, after.spectralOrder), 'shift-after')}`;
      if (view !== active) continue;
      document.getElementById('expected')!.textContent = print(row.expected) + ' ' + unit.symbol;
      document.getElementById('actual')!.textContent = row.observed;
      document.getElementById('corrected')!.textContent = corrected.observed;
      document.getElementById('capture')!.textContent = `${browser.engine} ${browser.version} · value ${row.value} in cell ${row.cell}`;
      const details = offset === 0 ? 'Both builds show the expected cell.'
        : `Before the fix, the label belongs to cell ${row.cell + offset}. The sample comes from cell ${row.cell}.`;
      document.getElementById('details')!.textContent = details +
        ` The plot has ${view.sampleCount} samples. The fix reduces the label count from ${view.labelCount} to ${fixed.labelCount}.`;
      for (const [suffix,base,channel] of [['',folder,row],['-after',fixedFolder,corrected]] as const) {
        const image = document.querySelector<HTMLImageElement>('#image' + suffix)!;
        image.alt = `${suffix ? 'After' : 'Before'} · WebKit hover at value ${channel.value}, showing ${channel.observed}`;
        image.src = new URL(channel.image,base).href;
        document.querySelector<HTMLAnchorElement>('#full' + suffix)!.href = image.src;
      }
    }
    if (sample === 248 && active.unit === 'velocity') {
      const expected = active.channels.find(row => row.cell === sample)!;
      const asSpeed = (v: number) => Math.round(v).toLocaleString('en', {signDisplay:'always'}).replace('-', '−');
      const fixed = after.cases.find(item => item.id === active.id)!.channels.find(row => row.cell === sample)!;
      status.textContent = `Expected ${asSpeed(expected.expected / 1000)} km/s. The widget shows ${asSpeed(parseFloat(expected.observed))} km/s. The fix restores ${asSpeed(parseFloat(fixed.observed))} km/s.`;
    } else {
      status.textContent = sample === 248
        ? 'At value 11 the velocity changes sign. Select the radio velocity row to see the captured label.'
        : 'Select a row to compare both captures. Offsets count frequency cells from the expected label.';
    }
  }
  update(false);
  screenshot.hidden = false;
}

start().catch(() => {status.textContent = 'Could not load the spectral labels. Reload to try again.';});
