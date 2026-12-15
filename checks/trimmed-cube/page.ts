import {fetchCube} from './recording.ts';

const folder = new URL('./captures/',document.baseURI);
const host = document.getElementById('images')!;
const finding = document.getElementById('finding')!;
const choices = document.getElementById('probes')!;
const labels = {negative: 'Center −1', positive: 'Border +1', margin: 'No data'};
const names = {before:'Before', after:'With #446'};

async function start() {
  const data = await fetchCube(folder);
  document.getElementById('browser')!.textContent =
    `Synthetic FITS cube · ${data.browser.engine} ${data.browser.version}`;
  document.getElementById('dimensions')!.textContent =
    `The stored block measures ${data.naxis.join(' × ')} samples, offset by (${data.trim.join(', ')}) in a 64 × 64 × 4 tile. Both builds use display limits of ${data.cuts.join(' and ')}.`;
  const views = (['before','after'] as const).map(key => {
    const rev = data.revisions[key];
    const pane = document.createElement('figure');
    pane.className = 'shot ' + key;
    pane.innerHTML = `
      <figcaption><span class="build-dot"></span>${names[key]}
        <a href="https://github.com/cds-astro/aladin-lite/commit/${rev}"><code>${rev.slice(0,7)}</code> ↗</a>
      </figcaption>
      <a class="screenshot"><img><span aria-hidden="true"></span></a>
      <p class="sample"><span></span><strong></strong></p>`;
    const image = pane.querySelector('img')!;
    image.width = data.width;
    image.height = data.height;
    image.alt = `${names[key]} · complete WebKit screenshot of the signed integer cube`;
    image.src = new URL(data[key],folder).href;
    pane.querySelector<HTMLAnchorElement>('.screenshot')!.href = image.src;
    host.append(pane);
    return {key, pane};
  });

  function select(index: number) {
    const probe = data.probes[index];
    for (const button of choices.querySelectorAll('button')) {
      button.setAttribute('aria-pressed',String(button.dataset.probe === probe.id));
    }
    host.style.setProperty('--x',100 * (probe.x + .5) / data.width + '%');
    host.style.setProperty('--y',100 * (probe.y + .5) / data.height + '%');
    for (const {key, pane} of views) {
      const rgb = probe[key].join(' ');
      pane.querySelector<HTMLElement>('.sample span')!.style.background = `rgb(${rgb})`;
      pane.querySelector('strong')!.textContent = 'RGB ' + rgb;
    }
    const detail = {
      negative:'The stored −1 is visible with the fix.',
      positive:'The positive border stays visible in both builds.',
      margin:'The trimmed margin stays empty in both builds.',
    };
    finding.textContent = `${detail[probe.id]} Pixel (${probe.x}, ${probe.y}) is marked in both images.`;
  }

  for (const [index,probe] of data.probes.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.probe = probe.id;
    button.textContent = labels[probe.id];
    button.addEventListener('click', () => {
      select(index);
      history.replaceState(null, '', '?probe=' + probe.id);
    });
    choices.append(button);
  }
  const requested = new URL(location.href).searchParams.get('probe');
  select(Math.max(0,data.probes.findIndex(row => row.id === requested)));
}

start().catch(() => {finding.textContent = 'Could not load the measurements. Reload to try again.';});
