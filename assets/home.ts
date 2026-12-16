import {methods, stats, type Dataset} from '../checks/render-cost/model.ts';
import {fetchCube} from '../checks/trimmed-cube/recording.ts';
import {fetchSpectra} from '../checks/spectral-labels/recording.ts';
import {fetchTiles} from '../checks/tile-fallback/recording.ts';
import {DEFAULT_CASE, fetchCases} from '../checks/hips-rim/captures.ts';
import {fetchReport, renderCost} from '../checks/projection-mesh/cost.ts';
import {fetchViews, offset, pixels} from '../checks/wcs-export/recording.ts';
import {plot} from '../checks/wcs-export/plot.ts';
import '../checks/wcs-export/plot.css';

async function display(id: string, folder: URL, images: string[], offsets?: (number | null)[]) {
  const panel = document.getElementById(id)!;
  await Promise.all([...panel.querySelectorAll('img')].map(async (image,index) => {
    image.src = new URL(images[index], folder).href;
    const value = offsets?.[index];
    if (value != null) image.parentElement!.querySelector('strong')!.textContent = `${value.toFixed(1)} px`;
    await image.decode();
  }));
  panel.hidden = false;
}

const root = new URL('./checks/', document.baseURI);
const mesh = new URL('projection-mesh/', root);
const rim = new URL('hips-rim/captures/', root);

// A fragment jump can happen while all the images are still hidden. Restore
// the target after layout settles, unless the reader has already taken over.
const jump = new AbortController();
if (location.hash === '#cost') {
  for (const event of ['pointerdown','wheel','touchstart','keydown']) {
    window.addEventListener(event, () => jump.abort(), {passive:true, signal:jump.signal});
  }
} else jump.abort();

// Each preview can fail independently without hiding links to the checks.
const original = fetchCases(rim).then(cases => {
  const selected = cases.find(({id}) => id === DEFAULT_CASE) ?? cases[0];
  return display('feature-preview', rim, [selected.before, selected.after]);
});

const raysPreview = import('../checks/pixel-rays/recording.json').then(({default: data}) => {
  const rim = data.samples.find(sample => sample.id === 'rim-north-east')!;
  return display('rays-preview', root, rim.shots.map(shot => 'data:image/png;base64,' + shot.png),
    rim.shots.map(shot => shot.metrics.centroidErrorDevicePx));
});

const renderPreview = fetch(new URL('render-cost/timing.json', root)).then(async response => {
  if (!response.ok) return;
  const {timing}: Dataset = await response.json();
  const scene = timing.find(item => item.chip === 'm5' && item.kind === 'aligned'
    && item.width === 3200 && item.batch === 6);
  if (!scene) return;
  const panel = document.querySelector<HTMLElement>('#render-preview dl')!;
  const {four, fused} = scene.paths.shared;
  methods.forEach((api, index) => {
    panel.querySelectorAll('dd')[index].textContent =
      [four, fused].map(draw => Math.round(stats(draw![api].wall).mid)).join(' → ');
  });
  panel.hidden = false;
});

const wcsPreview = fetchViews(new URL('wcs-export/', root)).then(views => {
  const preview = document.getElementById('wcs-preview')!;
  for (const panel of preview.querySelectorAll('figure')) {
    const view = views.find(row => row.id === panel.dataset.view)!;
    const star = view.stars.reduce((a,b) => offset(a,'exported') > offset(b,'exported') ? a : b);
    plot(panel.querySelector('svg')!, view, star, 'exported', true);
    panel.querySelector('strong')!.textContent = pixels(offset(star, 'exported')) + ' px';
  }
  preview.hidden = false;
});

const reportPreview = fetchReport(mesh).then(report => {
  renderCost(report, mesh);
  const {before,after} = report.recording.mesh.AIT;
  const kib = (row: typeof before) => ((row.vertexBytes + row.indexBytes) / 1024).toFixed(1);
  document.getElementById('tradeoff')!.textContent =
    `AIT uses ${before.triangles.toLocaleString('en')} → ${after.triangles.toLocaleString('en')} triangles but ${kib(before)} → ${kib(after)} KiB of WebGL buffers. Switching was faster in this test. Draw times overlap.`;
  const selected = report.recording.cases.find(({id}) => id === 'polar-south')!;
  const keys = ['before', 'rim', 'after'] as const;
  return display('mesh-preview', new URL('captures/', mesh), keys.map(key => selected[key]),
    keys.map(key => selected.pixelMetrics[key].centroidErrorDevicePx)).catch(() => {});
}).catch(() => {
  document.getElementById('cost')!.textContent = 'Could not load the measurements. Reload to try again.';
});

const tiles = new URL('tile-fallback/captures/', root);
const tilePreview = fetchTiles(tiles).then(recording => {
  const wide = recording.cases.find(item => item.id === 'wide')!;
  return display('tile-preview', tiles, [wide.before.image, wide.after.image]);
});

const spectra = new URL('spectral-labels/captures/', root);
const spectralPreview = fetchSpectra(spectra).then(report => {
  const panel = document.getElementById('spectral-preview')!;
  const views = report.cases.filter(row => row.unit === 'frequency');
  const channels = views.map(row => row.channels.find(item => item.cell === 247)!);
  const expected = channels[0].expectedHz;
  panel.innerHTML = '<p>Peak frequency · MHz</p>' + channels.map(row =>
    `<span style="--width:${100 * row.labelHz / expected}%">${(row.labelHz / 1e6).toFixed(1)}</span>`).join('');
  panel.hidden = false;
});

const cube = new URL('trimmed-cube/captures/', root);
const cubePreview = fetchCube(cube).then(recording =>
  display('trim-preview',cube,[recording.before,recording.after]));

void Promise.allSettled([original,raysPreview,renderPreview,wcsPreview,reportPreview,tilePreview,spectralPreview,cubePreview]).then(() => {
  if (!jump.signal.aborted && location.hash === '#cost') document.getElementById('cost')!.scrollIntoView();
  jump.abort();
});
