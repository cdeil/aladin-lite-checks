import {fetchViews, offset, pixels, type Prediction, type Star, type View} from './recording.ts';
import {plot} from './plot.ts';

const id = (name: string) => document.getElementById(name)!;
const headers = {exported: 'PNG header', signOnly: 'Sign only', corrected: 'Reference', fixed: 'With fix'};
const explanations = {
  mirror: 'Flipping the horizontal sign leaves the wrong angle. The reference also adjusts the rotation and scale.',
  zero: 'Without rotation, changing the sign alone brings all seven predictions within 0.01 px of the viewer.',
  control: 'Without the mirror, the header gives the right angle for a 27° rotation. The small residual comes from the scale.',
  tan: 'The header puts all seven stars too far from the centre. Dividing 110° by the width underestimates the step on the tangent plane.',
  sin: 'The header puts all seven stars too close to the centre. Dividing 110° by the width overestimates the step on the projection plane.',
};

function title(view: View) {
  return `${view.fov}° ${view.projection}` + (view.mirrored ? ' · mirror' : '') + (view.roll ? ` · ${view.roll}°` : '');
}

function summary(view: View, patched: View) {
  const row = document.createElement('tr');
  const label = document.createElement('th');
  label.scope = 'row';
  const link = document.createElement('a');
  link.href = '?case=' + view.id;
  link.textContent = title(view);
  label.append(link);
  row.append(label);
  for (const key of ['exported', 'signOnly'] as const) {
    row.insertCell().textContent = key === 'signOnly' && !view.mirrored
      ? '—' : pixels(Math.max(...view.stars.map(star => offset(star,key))));
  }
  row.insertCell().textContent = pixels(Math.max(...patched.stars.map(star => offset(star,'exported'))));
  return row;
}

function inspect(view: View, original: View, star: Star, mode: keyof typeof headers) {
  const label = headers[mode];
  const key = mode === 'fixed' ? 'exported' : mode;
  const distance = pixels(offset(star,key)) + ' px';
  id('finding').textContent = view.id === 'control'
    ? 'In this control, the original PNG header agrees to within 0.01 px.'
    : `The original PNG header puts star ${star.id} ${pixels(offset(original.stars.find(item => item.id === star.id)!,'exported'))} pixels away.`;
  const svg = document.querySelector<SVGSVGElement>('#field')!;
  const message = `${title(view)}. Star ${star.id}. ${label} offset from viewer ${distance}.`;
  id('announce').textContent = message;
  svg.setAttribute('aria-label', 'Viewer positions and header predictions. ' + message);
  plot(svg, view, star, key);
  id('legend').textContent = label;
  id('distance').textContent = `${star.id} · ${distance}`;
  const [ra,dec] = star.sky.map(value => value.toFixed(3).replace('-', '−'));
  id('sky').textContent = `ICRS · RA ${ra}° · Dec ${dec}°`;
  id('marker').textContent = 'Star ' + star.id;
  document.querySelector('.positions .prediction')!.textContent = label;
  const rows = document.querySelectorAll<HTMLTableRowElement>('.positions tbody tr');
  [star.viewer, star[key], star.png].forEach((pair, i) => {
    pair.forEach((value,j) => rows[i].cells[j+1].textContent = value.toFixed(i === 2 ? 0 : 2));
  });
  id('scope').textContent = mode === 'fixed' ? 'Measured from a PNG exported by the patched viewer.'
    : view.mirrored ? 'Sign only and Reference are calculated headers.' : 'Reference is a calculated header.';
  id('view').textContent = title(view);
  id('explanation').textContent = mode === 'fixed'
    ? 'The patched header accounts for reflection, rotation and the projection’s pixel scale.'
    : explanations[view.id];

  const parameters = id('parameters');
  id('compared').textContent = mode === 'fixed' ? 'With fix' : 'Reference';
  parameters.replaceChildren();
  for (const name of ['CDELT1', 'CDELT2', 'LONPOLE'] as const) {
    const row = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = name;
    row.append(label);
    for (const header of [original.header, mode === 'fixed' ? view.header : view.correctedHeader]) {
      row.insertCell().textContent = header[name].toFixed(name === 'LONPOLE' ? 0 : 8).replace('-', '−');
    }
    parameters.append(row);
  }
}

async function start() {
  const folder = new URL('./', document.baseURI);
  const [views, patched] = await Promise.all([fetchViews(folder),fetchViews(folder,true)]);
  const form = document.querySelector('form')!;
  const summaryRows = views.map((view,i) => summary(view,patched[i]));
  id('summary').append(...summaryRows);
  for (const star of views[0].stars) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'star';
    input.value = star.id;
    label.append(input, star.id);
    id('stars').append(label);
  }
  const fields = form.querySelectorAll<HTMLInputElement>('[name="field"]');
  const stars = form.querySelectorAll<HTMLInputElement>('[name="star"]');
  const choices = form.querySelectorAll<HTMLInputElement>('[name="header"]');

  function update(params: URLSearchParams, save: boolean) {
    const index = Math.max(0, views.findIndex(row => row.id === params.get('case')));
    const view = views[index];
    const starIndex = Math.max(0, view.stars.findIndex(point => point.id === params.get('star')));
    const star = view.stars[starIndex];
    const mode = params.get('header');
    const key = mode === 'fixed' || mode === 'corrected' || (mode === 'signOnly' && view.mirrored) ? mode : 'exported';
    const url = '?case=' + view.id + (star.id === 'A' ? '' : '&star=' + star.id)
      + (key === 'exported' ? '' : '&header=' + key);
    if (save && location.search !== url) history.pushState(null, '', url);
    id('permalink').setAttribute('href', url);
    form.dataset.header = key;
    for (const input of fields) input.checked = view.id === input.value;
    for (const input of stars) input.checked = star.id === input.value;
    for (const input of choices) {
      input.checked = key === input.value;
      input.disabled = input.value === 'signOnly' && !view.mirrored;
      const label = input.labels![0];
      label.hidden = input.disabled;
      const error = input.value === 'fixed' ? offset(patched[index].stars[starIndex],'exported')
        : offset(star, input.value as Prediction);
      label.querySelector('strong')!.textContent = pixels(error) + ' px';
    }
    summaryRows.forEach((row,i) => row.classList.toggle('current', views[i] === view));
    const selected = key === 'fixed' ? patched[index] : view;
    inspect(selected, view, selected.stars[starIndex], key);
  }

  const restore = () => update(new URLSearchParams(location.search), false);
  form.addEventListener('change', () => {
    const params = new URLSearchParams();
    for (const input of form.querySelectorAll<HTMLInputElement>(':checked')) {
      params.set(input.name === 'field' ? 'case' : input.name, input.value);
    }
    update(params, true);
  });
  document.querySelector('#field')!.addEventListener('click', event => {
    const marker = (event.target as Element).closest<SVGGElement>('[data-star]');
    if (marker) Array.from(stars).find(input => input.value === marker.dataset.star)?.click();
  });
  window.addEventListener('popstate', restore);
  restore();
  id('status').hidden = true;
  id('check').hidden = false;
}

start().catch(() => {id('status').textContent = 'Could not load the PNG measurements. Reload to try again.';});
