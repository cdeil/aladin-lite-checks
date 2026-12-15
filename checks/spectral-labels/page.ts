import {fetchSpectra, shift} from './recording.ts';

const folder = new URL('./captures/', document.baseURI);
const status = document.getElementById('status')!;
const units = {
  frequency: {title: 'Frequency', factor: 1e-6, symbol: 'MHz', decimals: 3},
  wavelength: {title: 'Wavelength', factor: 1e3, symbol: 'mm', decimals: 3},
  velocity: {title: 'Radio velocity', factor: 1e-3, symbol: 'km/s', decimals: 0},
};

async function start() {
  const {revision, browser, spectralOrder, cases, restFrequencyHz} = await fetchSpectra(folder);
  const source = document.querySelector<HTMLAnchorElement>('#revision')!;
  source.href = 'https://github.com/cds-astro/aladin-lite/commit/' + revision;
  source.textContent = revision.slice(0,7) + ' ↗';
  const params = new URLSearchParams(location.search);
  let sample = cases[0].channels.find(row => row.cell === Number(params.get('cell')))?.cell ?? 247;
  let active = cases.find(view => view.id === params.get('view')) ?? cases[1];
  const channels = document.getElementById('channels')!;
  const comparisons = document.getElementById('comparisons')!;
  const image = document.querySelector<HTMLImageElement>('#image')!;
  const screenshot = document.getElementById('recorded')!;
  const entries = cases.map(view => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.view = view.id;
    button.addEventListener('click', () => {active = view; update();});
    comparisons.append(button);
    return {view,button};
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
    for (const {view,button} of entries) {
      const row = view.channels.find(channel => channel.cell === sample)!;
      const unit = units[view.unit];
      const offset = shift(row,spectralOrder);
      const measured = view.unit === 'frequency' ? row.labelHz
        : view.unit === 'wavelength' ? 299792458 / row.labelHz
        : 299792458 * (1 - row.labelHz / restFrequencyHz);
      const print = (x: number) => (x * unit.factor).toFixed(unit.decimals).replace('-', '−');
      button.setAttribute('aria-pressed',String(view === active));
      button.innerHTML = `
        <span><b>${unit.title}</b><small>Center ${view.centerCell}</small></span>
        <span>${print(row.expected)}<small>${unit.symbol}</small></span>
        <span>${print(measured)}<small>${unit.symbol}</small></span>
        <span class="shift" data-match="${!offset}" style="--shift:${20 * Math.abs(offset)}%">
          ${String(offset).replace('-', '−')}<small>${Math.abs(offset) === 1 ? 'cell' : 'cells'}</small>
        </span>`;
      if (view !== active) continue;
      document.getElementById('unit')!.textContent = unit.title + ' · center cell ' + view.centerCell;
      document.getElementById('expected')!.textContent = print(row.expected) + ' ' + unit.symbol;
      document.getElementById('actual')!.textContent = row.observed;
      document.getElementById('capture')!.textContent = `${browser.engine} ${browser.version} · value ${row.value} in cell ${row.cell}`;
      const details = offset === 0 ? 'This label falls in the expected cell.'
        : `The label belongs to cell ${row.cell + offset}. The value comes from cell ${row.cell}.`;
      document.getElementById('details')!.textContent = details +
        ` The plot has ${view.labelCount} labels for ${view.sampleCount} samples.`;
      image.alt = `WebKit hover at value ${row.value}, showing ${row.observed}`;
      image.src = new URL(row.image,folder).href;
      document.querySelector<HTMLAnchorElement>('#full')!.href = image.src;
    }
    if (sample === 248 && active.unit === 'velocity') {
      const expected = active.channels.find(row => row.cell === sample)!;
      const asSpeed = (v: number) => Math.round(v).toLocaleString('en', {signDisplay:'always'}).replace('-', '−');
      status.textContent = `The velocity changes sign for value ${expected.value}. Expected ${asSpeed(expected.expected / 1000)} km/s. The widget shows ${asSpeed(parseFloat(expected.observed))} km/s.`;
    } else {
      status.textContent = sample === 248
        ? 'At value 11 the velocity changes sign. Select the radio velocity row to see the captured label.'
        : 'Select a row to see the captured hover label. Frequency offsets count grid cells from the expected lower edge.';
    }
  }
  update(false);
  screenshot.hidden = false;
}

start().catch(() => {status.textContent = 'Could not load the spectral labels. Reload to try again.';});
