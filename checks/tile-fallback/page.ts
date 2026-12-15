import {fetchTiles, versions, type View} from './recording.ts';

const folder = new URL('./captures/', document.baseURI);
const host = document.getElementById('builds')!;
const views = document.getElementById('views')!;
const finding = document.getElementById('finding')!;
const names = {before: 'Before #444', after: 'With #444', develop: 'Develop'};

function color(c: number[] | null) {
  if (c == null) return 'No value';
  const values = c.map(value => Number(value.toFixed(2)));
  return `<span class="swatch" style="background:rgb(${values.slice(0,3).join(' ')})"></span>${values.join(' ')}`;
}

async function start() {
  const {browser, revisions, cases} = await fetchTiles(folder);
  document.getElementById('fact')!.textContent = `${browser.engine} ${browser.version} · ${browser.cssViewport.join(' × ')} · AIT`;

  function show(view: View) {
    for (const button of views.querySelectorAll('button')) {
      button.setAttribute('aria-pressed',String(button.dataset.view === view.id));
    }
    finding.textContent = view.id === 'wide'
      ? 'All three builds load the 12 base tiles and read blue at the center. Only #444 draws the colors across the sky.'
      : 'At 5°, all three builds draw the same four regions. The center pixel and the probe agree.';
    host.replaceChildren();
    for (const version of versions) {
      const row = view[version];
      const build = document.createElement('figure');
      build.className = 'shot ' + version;
      const revision = revisions[version];
      build.innerHTML = `
        <figcaption><span class="build-dot"></span>${names[version]}
          <a href="https://github.com/cds-astro/aladin-lite/commit/${revision}"><code>${revision.slice(0,7)}</code> ↗</a>
        </figcaption>
        <a class="full"><img width="${browser.cssViewport[0]}" height="${browser.cssViewport[1]}"></a>
        <dl>
          <div class="primary"><dt>Colored area</dt><dd>${row.filledPercent.toFixed(2)}%</dd></div>
        </dl>`;
      const image = build.querySelector('img')!;
      image.alt = `${names[version]}, ${view.fovDegrees}° field, ${row.cellsSeen} of 12 sky regions visible. Open full screenshot.`;
      image.src = new URL(row.image, folder).href;
      build.querySelector<HTMLAnchorElement>('.full')!.href = image.src;
      host.append(build);
    }
    const metric = (name: string, value: (row: View['before']) => string | number) =>
      `<tr><th scope="row">${name}</th>${versions.map(key => `<td>${value(view[key])}</td>`).join('')}</tr>`;
    document.getElementById('readings')!.innerHTML = `
      <thead><tr><th scope="col">Measurement</th>${versions.map(key => `<th scope="col">${names[key]}</th>`).join('')}</tr></thead>
      <tbody>
        ${metric('Regions visible', row => `${row.cellsSeen} / 12`)}
        ${metric('Tiles loaded', row => row.tilesLoaded)}
        ${metric('Order-zero tiles', row => row.baseTilesLoaded)}
        ${metric('Allsky loaded / requested', row => `${row.allskyLoaded} / ${row.allskyRequests}`)}
        ${metric('Center RGB', row => color(row.centerPixel))}
        ${metric('Probe RGBA', row => color(row.probe))}
      </tbody>`;
  }

  for (const item of cases) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.view = item.id;
    button.textContent = `${item.title} · ${item.fovDegrees}°`;
    button.addEventListener('click', () => {
      show(item);
      history.replaceState(null, '', '?view=' + item.id);
    });
    views.append(button);
  }
  const requested = new URL(location.href).searchParams.get('view');
  show(cases.find(item => item.id === requested) ?? cases[0]);
}

start().catch(() => { finding.textContent = 'Could not load the measurements. Reload to try again.'; });
