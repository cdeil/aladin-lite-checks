import {offset, type View, type Star, type Prediction} from './recording.ts';

// Keep viewer labels fixed when switching headers. Three labels in the
// rotated field need extra clearance from the sign-only vectors.
const mirrorLabels: Record<string, string> = {B: 'right lower', F: 'below', G: 'left lower'};

// Both ends of a vector use the PNG's original 640 × 420 coordinate system.
// Draw lines first so that a short offset leaves both symbols visible.
export function plot(svg: SVGSVGElement, view: View, star: Star, key: Prediction, preview = false) {
  const lines = [], markers = [];
  for (const point of view.stars) {
    const [x,y] = point.viewer;
    const [u,v] = point[key];
    const active = point === star;
    const state = active ? 'selected' : 'other';
    const side = x < point.exported[0] ? 'left' : 'right';
    const placement = view.id === 'mirror' ? mirrorLabels[point.id] : undefined;
    // Keep B's label clear of C's touch target in the sign-only comparison.
    const target = view.id === 'mirror' && point.id === 'B' ? 'below' : x < u ? 'right' : 'left';
    const label = (position: string) => `<text class="${position}">${point.id}</text>`;
    lines.push(`<line class="${state}" x1="${x}" y1="${y}" x2="${u}" y2="${v}"/>`);
    markers.push(`<g class="${state}" data-star="${point.id}">
      <g class="target" transform="translate(${u} ${v})">
        <path d="M0 -10 L10 0 0 10 -10 0 Z"/>
        ${!preview && active && offset(point,key) > 85 ? label(target) : ''}
        <circle class="hit" r="23"/>
      </g>
      <g class="source" transform="translate(${x} ${y})">
        ${active ? '<circle class="halo" r="15"/>' : ''}
        <circle class="star" r="5"/>
        ${preview ? '' : label(placement ?? side)}
        <circle class="hit" r="23"/>
      </g>
    </g>`);
  }

  svg.innerHTML = `
    <path class="grid" d="M80 0V420 M160 0V420 M240 0V420 M320 0V420 M400 0V420 M480 0V420 M560 0V420
      M0 70H640 M0 140H640 M0 210H640 M0 280H640 M0 350H640"/>
    <path class="centre" d="M311 210h18 M320 201v18"/>
    ${preview ? '' : `<g class="scale" transform="translate(22 394)">
      <path d="M0 -5V5 M0 0H100 M100 -5V5"/><text x="50" y="-13">100 px</text>
    </g>`}
    ${lines.join('')}
    ${markers.join('')}`;
}
