import {DEFAULT_CASE, fetchCases} from './captures.ts';
import {MeshPair} from './engine.ts';
import {startViewer} from './viewer.ts';

const captureLabels: Record<string, string> = {
  'rim-north-east': 'Rim streak', 'rim-north-west': 'Faint source',
  'rim-south-east': 'Southeast rim', 'rim-south-west': 'Southwest rim',
  'polar-north': 'North polar cap', 'polar-south': 'South polar cap', control: 'Rim control',
};
const captureDescriptions: Record<string, string> = {
  'rim-north-east': 'The rim streak returns to a compact source near its expected position.',
  'rim-north-west': 'The source is barely visible before the fix. Its red signal is more than 20 times stronger in the fixed crop.',
  'rim-south-east': 'The fix brings a displaced source back close to its expected position.',
  'rim-south-west': 'On the opposite rim, the displaced source also returns to its expected position.',
  'polar-north': 'The source centroid moves farther from its expected position. The difference map shows which areas gain and lose accuracy.',
  'polar-south': 'The source centroid also moves farther from its expected position in the south.',
  control: 'The two crops are pixel-identical at normalized radius 0.9734, in the outer 6% of the map.',
};

const folder = new URL('./captures/', document.baseURI);
const order = Object.keys(captureLabels);
const cases = await fetchCases(folder).catch(() => []);
cases.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

startViewer({
  folder, cases, defaultCase: DEFAULT_CASE, compareGeometry: false,
  revisions: {before: '7cf8b0f', after: '25642c0'},
  load: code => MeshPair.load(code, folder.href),
  label: capture => captureLabels[capture.id] ?? capture.title,
  description: capture => captureDescriptions[capture.id] ?? capture.description,
  onProjection(code) {
    const summary = document.getElementById('polar-summary')!;
    summary.hidden = code !== 'AIT';
    summary.innerHTML = `Within 5° of either pole, RMS error fell while 40% of covered samples had higher error on the 3200 × 1600 grid. <a class="text-link" href="https://github.com/cdeil/aladin-lite-checks/blob/main/tools/capture/README.md#polar-cap-ray-errors">View both polar caps <span aria-hidden="true">↗</span></a>`;
  },
});
