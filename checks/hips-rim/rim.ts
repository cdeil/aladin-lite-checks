import { rasterizeRim, type MeshPair, type PaintMode } from './engine.ts';

type Point = {x: number; y: number};
type RimRaster = ReturnType<typeof rasterizeRim>;

const outerBandRadius = 0.94;
const coverageBandRadius = 0.9995;
const start = 0.25;

function wrap(fraction: number) {
  return ((fraction % 1) + 1) % 1;
}

export class RimView {
  #source: RimRaster | undefined;
  #minRadius = outerBandRadius;
  #mesh: MeshPair | undefined;
  readonly #before: HTMLCanvasElement;
  readonly #after: HTMLCanvasElement;
  readonly #markers: HTMLElement[];

  constructor(private readonly section: HTMLElement, onPick: (point: Point) => void) {
    this.#before = section.querySelector<HTMLCanvasElement>('#profile-before')!;
    this.#after = section.querySelector<HTMLCanvasElement>('#profile-after')!;
    this.#markers = [...section.querySelectorAll<HTMLElement>('.rim-marker')];
    const select = (u: number, v: number) => {
      if (!this.#source) return;
      const [x, y] = this.#source.clipAt(wrap(u + start), Math.max(0, Math.min(1, v)));
      onPick({x, y});
    };
    for (const canvas of [this.#before, this.#after]) {
      canvas.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        const box = canvas.getBoundingClientRect();
        select((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
      });
      canvas.addEventListener('pointermove', event => {
        if (!canvas.hasPointerCapture(event.pointerId)) return;
        const box = canvas.getBoundingClientRect();
        select((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
      });
      canvas.addEventListener('keydown', event => {
        const offsets: Record<string, [number, number]> = {
          ArrowLeft: [-0.008, 0], ArrowRight: [0.008, 0],
          ArrowUp: [0, -0.035], ArrowDown: [0, 0.035],
        };
        const delta = offsets[event.key];
        if (!delta) return;
        event.preventDefault();
        const marker = this.#markers[0];
        const u = marker.hidden ? 0.25 : parseFloat(marker.style.left) / 100;
        const v = marker.hidden ? 0.5 : parseFloat(marker.style.top) / 100;
        select(u + delta[0], v + delta[1]);
      });
    }
  }

  show(mesh: MeshPair, before: PaintMode, after: PaintMode | undefined, maxDegrees: number) {
    const coverage = before === 'coverage';
    const minRadius = coverage ? coverageBandRadius : outerBandRadius;
    if (this.#mesh !== mesh || minRadius !== this.#minRadius) {
      this.#mesh = mesh;
      this.#minRadius = minRadius;
      this.#source = rasterizeRim(mesh, {minRadius});
      this.section.classList.toggle('coverage',coverage);
      const depth = coverage ? '0.05%' : '6%';
      this.section.querySelector<HTMLElement>('.section-top .fineprint')!.textContent =
        `The outer ${depth} of the projected radius, from the edge at the top inward.`;
    }
    const source = this.#source!;
    const items = [[this.#before, before], [this.#after, after]] as const;
    this.section.hidden = false;
    this.section.querySelector<HTMLElement>('#rim-after-band')!.hidden = after === undefined;
    this.section.querySelector<HTMLElement>('#rim-before-label')!.lastChild!.textContent =
      before === 'difference' ? ' Change' : before === 'coverage' ? ' Coverage' : ' Before';
    this.#before.setAttribute('aria-label', before === 'difference' ? 'Signed change across the unwrapped rim' :
      before === 'coverage' ? 'Coverage across the unwrapped rim' : 'Before unwrapped rim');
    for (const [canvas, mode] of items) {
      if (!mode) continue;
      const image = source.raster.paint(mode, {maxDegrees});
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      const shift = Math.round(image.width * start);
      context?.putImageData(image, -shift, 0);
      context?.putImageData(image, image.width - shift, 0);
    }
  }

  point(location: Point) {
    const radius = Math.hypot(location.x, location.y);
    const u = wrap(Math.atan2(location.x, location.y) / (Math.PI * 2) - start);
    const v = (1 - radius) / (1 - this.#minRadius);
    for (const marker of this.#markers) {
      marker.hidden = v < 0 || v > 1;
      marker.style.left = `${u * 100}%`;
      marker.style.top = `${v * 100}%`;
    }
  }
}
