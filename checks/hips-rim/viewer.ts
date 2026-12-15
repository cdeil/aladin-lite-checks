import type {CaptureCase} from './captures.ts';
import panel from './viewer.html?raw';
import { RimView } from './rim.ts';
import {
  FULL_DOMAIN, MeshPair, PROJECTIONS, REVERSAL_CUTOFF, projectionNames as names,
  differenceColor, errorColor, projectionAspectRatio, supportsRim,
  type PaintMode, type ProjectionCode, type Raster,
} from './engine.ts';

type Point = {x: number; y: number};
type Layer = 'error' | 'difference' | 'reversals' | 'coverage';
type Version = 'before' | 'after';

const errorMax: Record<ProjectionCode, number> = {
  AIT: 1, TAN: 0.09, STG: 0.045, MER: 1.8, SIN: 7, ZEA: 14, MOL: 3.6,
};
function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing page element ${id}`);
  return element as T;
}

function isProjection(code: string | null): code is ProjectionCode {
  return PROJECTIONS.some(projection => code === projection);
}

function isLayer(value: string | null, coverage: boolean): value is Layer {
  return value === 'error' || value === 'difference' || value === 'reversals' || (coverage && value === 'coverage');
}

function urlPoint(params: URLSearchParams): Point | undefined {
  const x = params.get('x'), y = params.get('y');
  if (x === null || y === null || x === '' || y === '') return;
  const point = {x: Number(x), y: Number(y)};
  if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1) return point;
}

function pressed(buttons: Iterable<HTMLButtonElement>, matches: (button: HTMLButtonElement) => boolean) {
  for (const button of buttons) button.setAttribute('aria-pressed', String(matches(button)));
}

function degrees(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0°';
  if (Math.abs(value) < 0.001) return `${value.toPrecision(2)}°`;
  return `${value.toFixed(Math.abs(value) < 0.1 ? 3 : 2)}°`;
}

function signed(value: number, precision: number): string {
  return `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(precision)}`;
}

interface ViewerOptions {
  folder: URL;
  cases: CaptureCase[];
  defaultCase: string;
  revisions: {before: string; after: string};
  compareGeometry: boolean;
  load: (code: ProjectionCode) => Promise<MeshPair>;
  label: (capture: CaptureCase) => string;
  description: (capture: CaptureCase) => string;
  onProjection: (code: ProjectionCode) => void;
}

export function startViewer(options: ViewerOptions) {
  const {folder, compareGeometry} = options;
  const container = byId('viewer');
  container.innerHTML = panel;
  if (compareGeometry) {
    container.prepend(byId('projections'));
    container.querySelector<HTMLButtonElement>('[data-layer="coverage"]')!.hidden = false;
  }
  for (const tag of ['before', 'after'] as const) {
    byId(`shot-${tag}-rev`).textContent = options.revisions[tag].slice(0,7);
  }

  const params = new URLSearchParams(location.search);
  const maps = byId('maps'), mapLoad = byId('map-load');
  const mapBefore = byId<HTMLCanvasElement>('map-before'), mapAfter = byId<HTMLCanvasElement>('map-after');
  const profileSection = byId('rim-profile');
  const rim = new RimView(profileSection, next => {
    choosePoint(next);
    saveView();
  });
  const mapButtons = byId('map-modes').querySelectorAll<HTMLButtonElement>('button');
  const zoomButtons = byId('zoom-levels').querySelectorAll<HTMLButtonElement>('button');
  const caseList = byId('cases'), tabs = byId('projections');
  const projectionCache = new Map<ProjectionCode, Promise<MeshPair>>();
  const rasters = new Map<ProjectionCode, Raster>();
  const initialCode = params.get('projection'), initialLayer = params.get('view');
  const initialCase = params.get('case') ?? options.defaultCase;
  const initialCapture = options.cases.find(item => item.id === initialCase);
  const initialPoint = urlPoint(params);
  let code: ProjectionCode = isProjection(initialCode) ? initialCode : initialCapture?.projection ?? 'AIT';
  let layer: Layer = isLayer(initialLayer, compareGeometry) ? initialLayer : defaultLayer(initialCase);
  let cases: CaptureCase[] = [];
  let selectedCase: CaptureCase | undefined;
  let point: Point = initialPoint ?? {x: 0, y: 0};
  let zoom = 12;
  let mesh: MeshPair | undefined;
  let raster: Raster | undefined;
  let loadId = 0;
  let patternFrame = 0;

  function locationUrl(capture?: CaptureCase): URL {
    const url = new URL(location.pathname, location.origin);
    if (capture) {
      url.searchParams.set('case', capture.id);
    } else {
      if (selectedCase && selectedCase.id !== options.defaultCase) url.searchParams.set('case', selectedCase.id);
      url.searchParams.set('projection', code);
      url.searchParams.set('view', layer);
      url.searchParams.set('x', point.x.toFixed(7));
      url.searchParams.set('y', point.y.toFixed(7));
    }
    return url;
  }

  function saveView(capture?: CaptureCase) {
    history.replaceState(null, '', locationUrl(capture));
  }

  function setPreview(which: Version, capture: CaptureCase) {
    const image = byId<HTMLImageElement>(`shot-${which}`);
    image.alt = `${capture.title} synthetic source ${which === 'before' ? 'before the fix' : 'with the fix'}`;
    image.src = new URL(capture[which], folder).href;
  }

  function showCase(capture: CaptureCase) {
    selectedCase = capture;
    setPreview('before', capture);
    setPreview('after', capture);
    pressed(caseList.querySelectorAll<HTMLButtonElement>('button'), button => button.dataset.case === capture.id);
    const link = byId<HTMLAnchorElement>('case-link');
    link.href = locationUrl(capture).href;
    byId('case-location').textContent = `α ${capture.longitude.toFixed(2)}°   δ ${signed(capture.latitude, 2)}°`;
    byId('case-description').textContent = options.description(capture);
    for (const viewport of document.querySelectorAll<HTMLElement>('.shot-viewport')) {
      viewport.style.setProperty('--capture-x', String((capture.center[0] - capture.width / 2) / capture.width));
      viewport.style.setProperty('--capture-y', String((capture.center[1] - capture.height / 2) / capture.height));
    }
    const old = capture.pixelMetrics.before.centroidErrorDevicePx;
    const fixed = capture.pixelMetrics.after.centroidErrorDevicePx;
    const metric = byId('capture-metric'), value = byId('centroid-metric');
    if (capture.pixelMetrics.pixelsIdentical) {
      value.textContent = 'Identical pixels';
      metric.querySelector('span')!.textContent = compareGeometry ? 'Control projection' : 'Interior control';
      metric.hidden = false;
    } else if (old !== null && fixed !== null) {
      const dim = capture.id === 'rim-north-west';
      value.textContent = dim ? 'Source recovered' : `${old.toFixed(1)} → ${fixed.toFixed(1)} px`;
      metric.querySelector('span')!.textContent = dim ? 'Same input, clearly visible with the fix' : 'Centroid offset in device pixels';
      metric.hidden = false;
    } else {
      metric.hidden = true;
    }
  }

  function defaultLayer(id?: string): Layer {
    return !compareGeometry && id?.startsWith('polar-') ? 'difference' : 'error';
  }

  function chooseCase(capture: CaptureCase) {
    showCase(capture);
    point = {x: capture.x, y: capture.y};
    layer = defaultLayer(capture.id);
    saveView(capture);
    if (code !== capture.projection || !mesh) {
      void selectProjection(capture.projection);
    } else {
      showLayer();
      showPoint();
    }
  }

  function setupCases(projection: ProjectionCode, requested?: CaptureCase) {
    cases = options.cases.filter(capture => !compareGeometry || capture.projection === projection);
    caseList.replaceChildren();
    container.querySelector<HTMLElement>('.capture-section')!.hidden = compareGeometry && !cases.length;
    selectedCase = undefined;
    if (!cases.length) {
      byId('case-description').textContent = 'The matched browser captures could not be loaded.';
      return;
    }
    for (const capture of cases) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.case = capture.id;
      button.textContent = options.label(capture);
      button.addEventListener('click', () => chooseCase(capture));
      caseList.append(button);
    }
    const capture = requested && cases.includes(requested) ? requested : cases[0];
    showCase(capture);
    if (capture.projection === projection) point = {x: capture.x, y: capture.y};
  }

  function drawImage(canvas: HTMLCanvasElement, source: Raster, mode: PaintMode, maxDegrees = 1) {
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext('2d')?.putImageData(source.paint(mode, {maxDegrees}), 0, 0);
  }

  function gradient(fn: (unit: number) => [number, number, number, number]): string {
    const stops = Array.from({length: 21}, (_, i) => {
      const color = fn(i / 20);
      return `rgb(${color.slice(0, 3).map(Math.round).join(' ')}) ${i * 5}%`;
    });
    return `linear-gradient(90deg, ${stops.join(', ')})`;
  }

  function legend(title: string, units: string, ramp: string, labels: string[]) {
    byId('legend-title').textContent = title;
    byId('legend-unit').textContent = units;
    byId('legend-ramp').style.background = ramp;
    byId('legend-labels').replaceChildren(...labels.map(label => {
      const span = document.createElement('span');
      span.textContent = label;
      return span;
    }));
  }

  function showLayer() {
    pressed(mapButtons, button => button.dataset.layer === layer);
    const singleMap = layer === 'difference' || layer === 'coverage';
    byId('map-title-before').textContent = layer === 'difference' ? 'With fix − before' :
      layer === 'coverage' ? 'Coverage change' : 'Before';
    byId('map-hint').textContent = layer === 'coverage'
      ? 'Each color marks whether a mesh covers a point inside the projection.'
      : layer === 'difference' ? code === 'AIT' && !compareGeometry
        ? 'Orange marks higher error with the fix, including near the poles.' : 'Orange marks higher error with the fix.'
        : layer === 'reversals' ? 'Coral triangles reverse the local orientation of the sky.'
          : 'Select or drag on either map to inspect both builds. East is left.';
    mapAfter.parentElement!.parentElement!.hidden = singleMap;
    maps.classList.toggle('one-map', singleMap);
    mapBefore.setAttribute('aria-label', singleMap ? (layer === 'coverage' ? 'Coverage change' : 'Signed change in angular error') : `Before ${layer} map`);
    mapAfter.setAttribute('aria-label', `With fix ${layer} map`);
    if (!raster || !mesh) return;
    const {before, after, improved, worse, unchanged, covered, domain, gained, lost} = raster.stats;
    const fraction = (count: number) => {
      if (!covered) return '—';
      const pct = 100 * count / covered;
      if (pct > 0 && pct < 0.01) return '<0.01%';
      if (pct < 100 && pct > 99.99) return '>99.99%';
      return `${Math.round(pct * 100) / 100}%`;
    };
    byId('stat-improved').textContent = fraction(improved);
    byId('stat-worse').textContent = fraction(worse);
    byId('stat-unchanged').textContent = fraction(unchanged);
    const metric = layer === 'reversals' ? 'reversed triangles' : 'RMS error';
    byId('metric-before').textContent = singleMap ? '' : metric;
    byId('metric-after').textContent = metric;
    byId('rms-before').textContent = singleMap ? '' :
      layer === 'reversals' ? String(mesh.stats.beforeReversals) : degrees(before.rms);
    byId('rms-after').textContent = layer === 'reversals' ? String(mesh.stats.afterReversals) : degrees(after.rms);
    const n = new Intl.NumberFormat('en').format(covered);
    const grid = `${raster.width} × ${raster.height} grid`;
    byId('coverage-note').textContent = compareGeometry
      ? `${n} common samples · ${grid} · ${gained} gained · ${lost} lost · ${domain - covered - gained - lost} missed by both`
      : `${n} sampled positions inside the recorded mesh · ${grid}`;
    profileSection.hidden = !supportsRim(code);
    const canShowRim = !profileSection.hidden;
    const skyPoles = code === 'AIT' || code === 'MOL';
    const labels = byId('rim-labels').children;
    labels[1].textContent = skyPoles ? 'South' : 'Bottom';
    labels[3].textContent = skyPoles ? 'North' : 'Top';

    if (layer === 'coverage') {
      for (const kind of ['lost', 'gained'] as const) {
        const sample = raster.examples[kind];
        if (!sample) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'text-link';
        button.textContent = `Inspect a ${kind} sample`;
        button.addEventListener('click', () => {
          choosePoint(sample);
          saveView();
          byId('point-values').scrollIntoView({block:'center'});
        });
        byId('coverage-note').append(button);
      }
      drawImage(mapBefore, raster, 'coverage');
      if (canShowRim) rim.show(mesh, 'coverage', undefined, 1);
      legend('Sample coverage', '', 'linear-gradient(90deg, #55dbe2 25%, #0f162b 25% 50%, #f97782 50% 75%, #ff9d59 75%)',
        ['Gained', 'Both', 'Neither', 'Lost']);
    } else if (layer === 'difference') {
      const max = compareGeometry ? errorMax[code] : 0.6;
      drawImage(mapBefore, raster, 'difference', max);
      if (canShowRim) rim.show(mesh, 'difference', undefined, max);
      legend('Change in angular error', 'Degrees',
        gradient(unit => differenceColor(2 * unit - 1, 1)), [`≤ −${max}°`, '0°', `≥ +${max}°`]);
    } else if (layer === 'reversals') {
      drawImage(mapBefore, raster, 'before-reversals');
      drawImage(mapAfter, raster, 'after-reversals');
      if (canShowRim) rim.show(mesh, 'before-reversals', 'after-reversals', 1);
      legend('Triangle orientation', '', 'linear-gradient(90deg, #0f162b 50%, #f97782 50%)', ['Forward', 'Reversed']);
    } else {
      const max = errorMax[code];
      drawImage(mapBefore, raster, 'before', max);
      drawImage(mapAfter, raster, 'after', max);
      if (canShowRim) rim.show(mesh, 'before', 'after', max);
      const clipped = Math.max(before.max, after.max) > max;
      legend('Angular separation', 'Degrees · shared scale',
        gradient(unit => errorColor(unit, 1)), [degrees(0), degrees(max / 4), degrees(max / 2), degrees(3 * max / 4), `${clipped ? '≥ ' : ''}${degrees(max)}`]);
    }
  }

  function clearMap(canvas: HTMLCanvasElement) {
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  }

  async function selectProjection(next: ProjectionCode) {
    code = next;
    options.onProjection(next);
    const request = ++loadId;
    mesh = undefined;
    raster = undefined;
    maps.style.setProperty('--map-ratio', String(projectionAspectRatio(next)));
    maps.setAttribute('aria-busy', 'true');
    pressed(tabs.querySelectorAll<HTMLButtonElement>('button'), button => button.dataset.projection === next);
    byId('projection-status').textContent = names[next];
    profileSection.hidden = true;
    mapLoad.textContent = 'Loading the recorded meshes…';
    for (const id of ['rms-before', 'rms-after', 'stat-improved', 'stat-worse', 'stat-unchanged']) {
      byId(id).textContent = '—';
    }
    byId('coverage-note').textContent = '';
    byId('legend-ramp').style.background = '';
    byId('legend-labels').replaceChildren();
    clearMap(mapBefore);
    clearMap(mapAfter);
    showLayer();
    showPoint();
    try {
      let promised = projectionCache.get(next);
      if (!promised) {
        promised = options.load(next);
        projectionCache.set(next, promised);
      }
      const loaded = await promised;
      if (request !== loadId) return;
      mesh = loaded;
      raster = rasters.get(next);
      if (!raster) {
        raster = mesh.rasterize(FULL_DOMAIN, 640, 640 / projectionAspectRatio(next));
        rasters.set(next, raster);
      }
      const changed = mesh.stats.changedTriangles;
      byId('projection-status').textContent = compareGeometry
        ? `${mesh.stats.triangles.toLocaleString('en')} → ${mesh.stats.afterTriangles.toLocaleString('en')} triangles`
        : changed
        ? `${changed.toLocaleString('en')} triangles changed`
        : 'Recorded meshes identical';
      mapLoad.textContent = '';
      showLayer();
      showPoint();
    } catch {
      projectionCache.delete(next);
      if (request !== loadId) return;
      mapLoad.textContent = `The ${next} mesh could not be loaded. Select the projection to retry.`;
    } finally {
      if (request === loadId) maps.setAttribute('aria-busy', 'false');
    }
  }

  function marker(sample: Point, selected: boolean): HTMLElement {
    const node = document.createElement('span');
    node.className = selected ? 'map-marker selection' : 'map-marker';
    node.style.left = `${(sample.x + 1) * 50}%`;
    node.style.top = `${(1 - sample.y) * 50}%`;
    return node;
  }

  function updatePatterns() {
    const ideal = byId<HTMLCanvasElement>('pattern-ideal'),
      before = byId<HTMLCanvasElement>('pattern-before'),
      after = byId<HTMLCanvasElement>('pattern-after');
    const current = point, currentMesh = mesh;
    if (!currentMesh || !currentMesh.sample(current.x, current.y)) {
      [ideal, before, after].forEach(clearMap);
      return;
    }
    const vertical = 0.42 / zoom;
    const horizontal = vertical / projectionAspectRatio(code);
    const source = currentMesh.rasterize({
      left: current.x - horizontal, right: current.x + horizontal,
      top: current.y + vertical, bottom: current.y - vertical,
    }, 152, 152);
    const pattern = {...current, sigmaDegrees: selectedCase?.sigmaDegrees ?? 0.16};
    const items = [[ideal, 'ideal-pattern'], [before, 'before-pattern'], [after, 'after-pattern']] as const;
    for (const [canvas, mode] of items) {
      canvas.width = source.width;
      canvas.height = source.height;
      canvas.getContext('2d')?.putImageData(source.paint(mode, {pattern}), 0, 0);
    }
    byId('pattern-note').textContent = `Simulated source with a ${pattern.sigmaDegrees}° Gaussian width. All three views share the same center, field and contrast.`;
  }

  function showPoint() {
    const sample = mesh?.sample(point.x, point.y);
    const old = sample?.before, fixed = sample?.after;
    byId('point-coordinates').textContent = `Screen x ${signed(point.x, 5)}   y ${signed(point.y, 5)}`;
    for (const overlay of document.querySelectorAll('.map-overlay')) {
      overlay.replaceChildren(...(cases.filter(capture => capture.projection === code).map(capture => marker(capture, false))), marker(point, true));
    }
    byId('point-before').textContent = old ? degrees(old.error) : '—';
    byId('point-after').textContent = fixed ? degrees(fixed.error) : '—';
    const difference = old && fixed ? fixed.error - old.error : NaN;
    const delta = byId('point-delta');
    delta.textContent = old && fixed ? `${difference > 0 ? '+' : difference < 0 ? '−' : ''}${degrees(Math.abs(difference))}` : '—';
    delta.classList.toggle('worse', difference > 0);
    delta.classList.toggle('better', difference < 0);
    byId('point-context').textContent = !mesh ? '' :
      !sample ? 'This point is outside the projection.' :
      !old && !fixed ? 'Neither mesh covers this point.' :
      !old ? 'Only the new mesh covers this point.' :
      !fixed ? 'Only the original mesh covers this point.' :
      old.triangle.ratio < REVERSAL_CUTOFF && fixed.triangle.ratio >= REVERSAL_CUTOFF ? 'The fix restores the triangle’s orientation.' :
        fixed.triangle.ratio < REVERSAL_CUTOFF ? 'The triangle has reversed orientation with the fix.' : '';
    if (supportsRim(code) && mesh) rim.point(point);
    cancelAnimationFrame(patternFrame);
    patternFrame = requestAnimationFrame(updatePatterns);
  }

  function clamp(value: number): number {
    return Math.max(-1, Math.min(1, value));
  }

  function choosePoint(next: Point) {
    point = {x: clamp(next.x), y: clamp(next.y)};
    showPoint();
  }

  function mapPosition(event: PointerEvent, canvas: HTMLCanvasElement): Point {
    const box = canvas.getBoundingClientRect();
    const x = 2 * (event.clientX - box.left) / box.width - 1;
    const y = 1 - 2 * (event.clientY - box.top) / box.height;
    const distance = (capture: CaptureCase) => Math.hypot((capture.x - x) * box.width, (capture.y - y) * box.height);
    const nearest = cases.find(capture => capture.projection === code && distance(capture) < 16);
    return nearest ? {x: nearest.x, y: nearest.y} : {x, y};
  }

  for (const canvas of [mapBefore, mapAfter]) {
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      choosePoint(mapPosition(event, canvas));
    });
    canvas.addEventListener('pointermove', event => {
      if (canvas.hasPointerCapture(event.pointerId)) choosePoint(mapPosition(event, canvas));
    });
    canvas.addEventListener('pointerup', event => {
      if (canvas.hasPointerCapture(event.pointerId)) saveView();
    });
    canvas.addEventListener('keydown', event => {
      const step = event.shiftKey ? 0.05 : 0.008;
      const offsets: Record<string, Point> = {
        ArrowLeft: {x: -step, y: 0}, ArrowRight: {x: step, y: 0},
        ArrowUp: {x: 0, y: step}, ArrowDown: {x: 0, y: -step},
      };
      const delta = offsets[event.key];
      if (!delta) return;
      event.preventDefault();
      choosePoint({x: point.x + delta.x, y: point.y + delta.y});
      saveView();
    });
  }

  const order: ProjectionCode[] = compareGeometry ? ['AIT', 'MOL', 'SIN', 'ZEA', 'MER', 'TAN', 'STG']
    : ['AIT', ...PROJECTIONS.filter(key => key !== 'AIT')];
  for (const projection of order) {
    const button = document.createElement('button');
    const abbreviation = document.createElement('strong');
    const name = document.createElement('span');
    abbreviation.textContent = projection;
    name.textContent = names[projection];
    button.type = 'button';
    button.dataset.projection = projection;
    button.setAttribute('aria-label', `${projection} ${names[projection]}`);
    button.append(abbreviation, name);
    button.addEventListener('click', () => {
      if (projection !== code) {
        point = projection === selectedCase?.projection ? {x: selectedCase.x, y: selectedCase.y} : {x: 0, y: 0};
        if (compareGeometry) setupCases(projection);
        layer = 'error';
      }
      void selectProjection(projection);
      saveView();
    });
    tabs.append(button);
  }

  for (const button of mapButtons) {
    button.addEventListener('click', () => {
      const next = button.dataset.layer ?? null;
      if (!isLayer(next, compareGeometry)) return;
      layer = next;
      showLayer();
      showPoint();
      saveView();
    });
  }
  for (const button of zoomButtons) {
    button.addEventListener('click', () => {
      zoom = Number(button.dataset.zoom);
      pressed(zoomButtons, candidate => Number(candidate.dataset.zoom) === zoom);
      showPoint();
    });
  }

  setupCases(code, initialCapture);
  if (initialPoint) point = initialPoint;
  return selectProjection(code).then(() => {
    // The target may be created after the browser has attempted its fragment jump.
    if (location.hash === '#inspect') byId('inspect').scrollIntoView();
  });
}
