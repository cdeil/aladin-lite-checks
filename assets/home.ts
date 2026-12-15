import { DEFAULT_CASE, fetchCases } from '../checks/hips-rim/captures.ts';

const folder = new URL('./checks/hips-rim/captures/', document.baseURI);
try {
  const cases = await fetchCases(folder);
  const selected = cases.find(({id}) => id === DEFAULT_CASE) ?? cases[0];
  const before = document.querySelector<HTMLImageElement>('#preview-before');
  const after = document.querySelector<HTMLImageElement>('#preview-after');
  const preview = document.querySelector<HTMLElement>('#feature-preview');
  if (before && after && preview) {
    before.src = new URL(selected.before, folder).href;
    after.src = new URL(selected.after, folder).href;
    before.alt = 'Synthetic source stretched into a streak';
    after.alt = 'The same source rendered as a compact spot';
    await Promise.all([before.decode(), after.decode()]);
    preview.hidden = false;
  }
} catch {
  // The check remains available if a preview image cannot be loaded.
}
