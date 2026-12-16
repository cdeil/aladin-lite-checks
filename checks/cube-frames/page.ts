type Test = 'map' | 'spectrum';
type Sample = {
  frame: 'galactic' | 'equatorial';
  display: 'gal' | 'icrs';
  build: Test | 'before';
  image: string;
  tile: number;
  rgba: number[];
  finite: number[];
};
type FrameReport = {
  browser: {engine:string; version:string};
  revisions: Record<Sample['build'], string>;
  icrs: number[];
  counts: number[];
  fov: number;
  samples: Sample[];
};

const captures = new URL('./captures/',document.baseURI);
const element = (id: string) => document.getElementById(id)!;
const selectors = document.querySelectorAll<HTMLButtonElement>('#cases button');
const controls = document.querySelectorAll<HTMLButtonElement>('#controls button');
const query = new URLSearchParams(location.search);
let test: Test = query.get('case') === 'spectrum' ? 'spectrum' : 'map';
let control = query.get('control') === '1';

function panel(sample: Sample, report: FrameReport) {
  const before = sample.build === 'before';
  const label = before ? 'Before' : test === 'map' ? 'Map fix' : 'Spectrum fix';
  const figure = document.createElement('figure');
  figure.className = 'shot ' + (before ? 'before' : 'after');
  figure.innerHTML = `
    <figcaption><span class="build-dot"></span>${label}<code></code></figcaption>
    <a class="capture"><img width="840" height="462"></a>
    <div class="metric"><span></span><strong></strong></div>`;
  figure.querySelector('code')!.textContent = report.revisions[sample.build].slice(0,8);
  const img = figure.querySelector('img')!;
  img.src = new URL(sample.image,captures).href;
  const absent = sample.rgba[0] === 60;
  img.alt = `${label} · ${absent ? 'blank field around the pink circle' : 'bright marker under the pink circle'}`;
  figure.querySelector('a')!.href = img.src;
  const metric = figure.querySelector('.metric')!;
  metric.querySelector('span')!.textContent = test === 'map' ? 'Centre grey' : 'Samples';
  metric.querySelector('strong')!.textContent = test === 'map' ?
    String(sample.rgba[0]) : `${sample.finite.length} / ${report.counts.length}`;
  if (test === 'spectrum') {
    const bars = document.createElement('div');
    bars.className = 'bars';
    if (!sample.finite.length) {
      bars.textContent = 'No finite values';
      bars.classList.add('empty');
    }
    for (const [i,value] of sample.finite.entries()) {
      const bar = document.createElement('span');
      bar.style.setProperty('--level', value/40*100 + '%');
      bar.textContent = String(value);
      bar.setAttribute('aria-label', `Channel ${i+1}, ${value} counts`);
      bars.append(bar);
    }
    figure.append(bars);
  }
  return figure;
}

function render(report: FrameReport) {
  const map = test === 'map';
  const frame = !map && control ? 'equatorial' : 'galactic';
  const display = (map && !control) || frame === 'equatorial' ? 'icrs' : 'gal';
  const rows = report.samples.filter(row => row.frame === frame && row.display === display);
  const before = rows.find(row=>row.build==='before')!;
  const after = rows.find(row=>row.build===test)!;
  const subject = frame === 'galactic' ? 'Galactic' : 'ICRS';
  const labels = map ? ['ICRS','Galactic'] : ['Galactic','ICRS'];
  selectors.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.case === test)));
  controls.forEach((button,i) => {
    button.setAttribute('aria-pressed',String(control === (i===1)));
    button.textContent = labels[i];
  });
  const result = map ? 'Switching to ICRS hides the tile' : 'A visible tile yields no spectrum';
  const match = map ? 'Both builds draw the marker' : 'Both builds read all four channels';
  element('finding').textContent = control ? match : result;
  element('context').textContent = `${control ? 'Control · ' : ''}${subject} survey · Tile ${after.tile}`;
  element('switch-label').textContent = map ? 'Display frame' : 'Survey frame';
  element('pair').replaceChildren(panel(before,report),panel(after,report));
  element('expected').textContent = map ?
    'The marker should stay bright in both frames. The Galactic view is the control.' :
    `Expected counts in channel order · ${report.counts.join('  /  ')}. The display matches each survey frame.`;
  element('change').textContent = map ?
    'Rotate the Galactic tile vertices into the display frame before subdivision and projection. The marker stays under the pink circle as the sky rotates.' :
    'Convert the ICRS target to the survey frame before selecting a HEALPix cell. The Galactic grid puts it in tile 151. Using ICRS angles directly selects tile 3. The green outline shows the selected cell.';
  element('measurement').textContent = map ?
    'Channel 3 holds 35 counts. Display limits of 0 to 40 predict grey 223 ± 3 on an 8-bit scale. We read the WebGL pixel beneath the pink overlay. The green spectrum outline is a separate check.' :
    'The bars show the finite values the spectrum widget received, in channel order. Each survey supplies one four-channel tile.';
  element('scope').textContent = `${report.browser.engine} ${report.browser.version} · SIN projection · ${report.fov}° field · ICRS (${report.icrs.map(n=>n.toFixed(5)+'°').join(', ')}).`;
  const link = document.createElement('a');
  link.href = 'https://github.com/cdeil/aladin-lite/commit/' + report.revisions[test];
  link.textContent = 'View the patch ↗';
  const share = document.createElement('a');
  share.href = '?case='+test+(control ? '&control=1' : '');
  share.textContent = 'Link to this view';
  element('links').replaceChildren(link,share);
  element('status').className = 'visually-hidden';
  element('status').textContent = element('finding').textContent;
  element('results').hidden = false;
  document.querySelector<HTMLElement>('.method')!.hidden = false;
}

async function start() {
  const response = await fetch(new URL('manifest.json',captures));
  if (!response.ok) throw Error('Missing capture data');
  const report: FrameReport = await response.json();
  render(report);
  for (const button of [...selectors,...controls]) {
    button.addEventListener('click', () => {
      if (button.dataset.case) {
        test = button.dataset.case as Test;
        control = false;
      } else control = button.dataset.control === 'true';
      render(report);
      history.replaceState(null,'','?case='+test+(control ? '&control=1' : ''));
    });
  }
}
start().catch(() => {element('status').textContent = 'Could not load the captures. Reload to try again.';});
