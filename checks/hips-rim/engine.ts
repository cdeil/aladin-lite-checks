export const PROJECTIONS = ["TAN", "STG", "MER", "SIN", "ZEA", "AIT", "MOL"] as const;
export type ProjectionCode = typeof PROJECTIONS[number];
export type ClipRect = Readonly<{left: number; right: number; bottom: number; top: number}>;
export const FULL_DOMAIN: ClipRect = {left: -1, right: 1, bottom: -1, top: 1};
export const REVERSAL_CUTOFF = -1e-9;

type Ray = [number, number, number];
type Color = [number, number, number, number];
export type ErrorStats = {rms: number; median: number; p95: number; max: number};
export type MeshStats = {
  vertices: number; triangles: number; changedTriangles: number;
  beforeReversals: number; afterReversals: number; newReversals: number;
};
export type RasterStats = {
  total: number; covered: number;
  before: ErrorStats; after: ErrorStats;
  improved: number; worse: number; unchanged: number;
  beforeReversals: number; afterReversals: number; changedTriangles: number;
};
export type Lookup = {
  x: number; y: number; triangle: number;
  before: number; after: number; beforeRatio: number; afterRatio: number;
};
export type PaintMode = "before" | "after" | "difference" | "before-reversals" | "after-reversals"
  | "before-pattern" | "after-pattern" | "ideal-pattern";
export type Pattern = {x: number; y: number; sigmaDegrees: number};
export type PaintOptions = {maxDegrees?: number; pattern?: Pattern};

const RAD_TO_DEG = 180 / Math.PI;
const BINS = 32;
const INSIDE_TOLERANCE = 1e-10;
const MIN_CROSS = 1e-10;

export function projectionAspectRatio(code: ProjectionCode): number {
  return code === "AIT" || code === "MOL" ? 2 : 1;
}

// Analytic inverse in the unrotated Aladin ray frame. See method.md for the
// normalization of each projection plane and the physical display aspect.
export function analyticRay(code: ProjectionCode, x: number, y: number): Ray | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1 || Math.abs(y) > 1) {
    return null;
  }

  if (code === "MER") {
    // At x = 1 the mathematical seam limit is defined even though mapproj
    // excludes that endpoint. The same meridian occurs at x = -1.
    const z = Math.tanh(Math.PI * y);
    const radius = 1 / Math.cosh(Math.PI * y);
    return [-radius * Math.sin(Math.PI * x), z, radius * Math.cos(Math.PI * x)];
  }

  if (code === "TAN" || code === "STG") {
    const u = Math.PI * x;
    const v = Math.PI * y;
    const r2 = u * u + v * v;
    if (code === "TAN") {
      const inverse = 1 / Math.sqrt(1 + r2);
      return [-u * inverse, v * inverse, inverse];
    }
    const t = r2 / 4;
    return [-u / (1 + t), v / (1 + t), (1 - t) / (1 + t)];
  }

  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  if (code === "SIN") return [-x, y, Math.sqrt(1 - r2)];
  if (code === "ZEA") {
    const scale = 2 * Math.sqrt(1 - r2);
    return [-x * scale, y * scale, 1 - 2 * r2];
  }

  if (code === "AIT") {
    const scale = Math.sqrt(2 - r2);
    const longitude = 2 * Math.atan2(x * scale, 1 - r2);
    const sineLatitude = clamp(y * scale, -1, 1);
    // The pair is cos(latitude) times cos/sin of half the longitude.
    // hypot avoids subtracting two nearly equal values near the poles.
    const cosineLatitude = Math.hypot(1 - r2, x * scale);
    return [-cosineLatitude * Math.sin(longitude), sineLatitude,
      cosineLatitude * Math.cos(longitude)];
  }

  const cosineTheta = Math.sqrt((1 - y) * (1 + y));
  if (cosineTheta === 0) return [0, Math.sign(y), 0];
  const longitude = Math.PI * clamp(x / cosineTheta, -1, 1);
  // Compute 1 - |sin(latitude)| directly near a pole. theta - sin(theta)
  // needs a series when both terms become small and nearly equal.
  const gap = 2 * Math.acos(Math.abs(y));
  const gapSquared = gap * gap;
  const latitudeGap = (gap < 0.02
    ? gap * gapSquared * (1 / 6 - gapSquared / 120 + gapSquared * gapSquared / 5040)
    : gap - Math.sin(gap)) / Math.PI;
  const sineLatitude = Math.sign(y) * (1 - latitudeGap);
  const cosineLatitude = Math.sqrt(latitudeGap * (2 - latitudeGap));
  return [-cosineLatitude * Math.sin(longitude), sineLatitude,
    cosineLatitude * Math.cos(longitude)];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function radiansBetween(left: Ray, right: Ray): number {
  // For unit vectors a chord retains precision even at sub-arcsecond angles.
  const dx = left[0] - right[0];
  const dy = left[1] - right[1];
  const dz = left[2] - right[2];
  return 2 * Math.asin(Math.min(1, Math.sqrt(dx * dx + dy * dy + dz * dz) / 2));
}

type Triangle = {
  id: number; a: number; b: number; c: number;
  x: number; y: number; uX: number; uY: number; vX: number; vY: number;
  beforeRatio: number; afterRatio: number; changed: boolean;
};

function determinant(mesh: Float32Array, a: number, b: number, c: number): number {
  const x = mesh[a + 2]!, y = mesh[a + 3]!, z = mesh[a + 4]!;
  const u = mesh[b + 2]!, v = mesh[b + 3]!, w = mesh[b + 4]!;
  const p = mesh[c + 2]!, q = mesh[c + 3]!, r = mesh[c + 4]!;
  return x * (v * r - w * q) - y * (u * r - w * p) + z * (u * q - v * p);
}

function interpolation(mesh: Float32Array, triangle: Triangle, u: number, v: number): Ray | null {
  const w = 1 - u - v;
  const {a, b, c} = triangle;
  const x = w * mesh[a + 2]! + u * mesh[b + 2]! + v * mesh[c + 2]!;
  const y = w * mesh[a + 3]! + u * mesh[b + 3]! + v * mesh[c + 3]!;
  const z = w * mesh[a + 4]! + u * mesh[b + 4]! + v * mesh[c + 4]!;
  const length = Math.sqrt(x * x + y * y + z * z);
  return length > 0 ? [x / length, y / length, z / length] : null;
}

function littleEndian<T extends Float32Array | Uint16Array>(
  buffer: ArrayBuffer, bytes: 2 | 4, name: string,
  create: (n: number) => T, read: (view: DataView, offset: number) => number,
): T {
  if (buffer.byteLength === 0 || buffer.byteLength % bytes !== 0) {
    throw new Error(`Invalid length for ${name}`);
  }
  const view = new DataView(buffer);
  const result = create(buffer.byteLength / bytes);
  for (let i = 0; i < result.length; i++) result[i] = read(view, i * bytes);
  return result;
}

export class MeshPair {
  readonly stats: MeshStats;
  readonly #triangles: Triangle[] = [];
  readonly #bins = Array.from({length: BINS * BINS}, () => [] as Triangle[]);

  constructor(
    readonly code: ProjectionCode,
    private readonly before: Float32Array,
    private readonly after: Float32Array,
    indices: Uint16Array,
  ) {
    if (before.length < 15 || before.length !== after.length || before.length % 5 !== 0
      || indices.length < 3 || indices.length % 3 !== 0) {
      throw new Error(`Invalid ${code} mesh dimensions`);
    }

    for (let i = 0; i < before.length; i += 5) {
      if (!Number.isFinite(before[i]) || !Number.isFinite(before[i + 1])
        || before[i] !== after[i] || before[i + 1] !== after[i + 1]) {
        throw new Error(`Mismatched ${code} clip geometry at vertex ${i / 5}`);
      }
      for (const mesh of [before, after]) {
        const length = Math.hypot(mesh[i + 2]!, mesh[i + 3]!, mesh[i + 4]!);
        if (!Number.isFinite(length) || Math.abs(length - 1) > 1e-4) {
          throw new Error(`Invalid ${code} ray at vertex ${i / 5}`);
        }
      }
    }

    this.stats = {vertices: before.length / 5, triangles: indices.length / 3,
      changedTriangles: 0, beforeReversals: 0, afterReversals: 0, newReversals: 0};
    for (let id = 0; id < indices.length / 3; id++) {
      const a = indices[3 * id]! * 5, b = indices[3 * id + 1]! * 5, c = indices[3 * id + 2]! * 5;
      if (Math.max(a, b, c) >= before.length) throw new Error(`Invalid index in triangle ${id}`);
      const x = before[a]!, y = before[a + 1]!;
      const bx = before[b]!, by = before[b + 1]!, cx = before[c]!, cy = before[c + 1]!;
      const cross = (bx - x) * (cy - y) - (cx - x) * (by - y);
      if (Math.abs(cross) <= MIN_CROSS) continue;
      const beforeRatio = -determinant(before, a, b, c) / (4 * cross);
      const afterRatio = -determinant(after, a, b, c) / (4 * cross);
      const changed = [a, b, c].some(i => [2, 3, 4].some(d => before[i + d] !== after[i + d]));
      const triangle: Triangle = {id, a, b, c, x, y,
        uX: (cy - y) / cross, uY: (x - cx) / cross,
        vX: (y - by) / cross, vY: (bx - x) / cross, beforeRatio, afterRatio, changed};
      this.#triangles[id] = triangle;
      if (changed) this.stats.changedTriangles++;
      if (beforeRatio < REVERSAL_CUTOFF) this.stats.beforeReversals++;
      if (afterRatio < REVERSAL_CUTOFF) {
        this.stats.afterReversals++;
        if (beforeRatio >= REVERSAL_CUTOFF) this.stats.newReversals++;
      }

      const left = this.#bin(Math.min(x, bx, cx) - INSIDE_TOLERANCE);
      const right = this.#bin(Math.max(x, bx, cx) + INSIDE_TOLERANCE);
      const bottom = this.#bin(Math.min(y, by, cy) - INSIDE_TOLERANCE);
      const top = this.#bin(Math.max(y, by, cy) + INSIDE_TOLERANCE);
      for (let row = bottom; row <= top; row++) {
        for (let col = left; col <= right; col++) this.#bins[row * BINS + col]!.push(triangle);
      }
    }
  }

  static async load(code: ProjectionCode, baseUrl = "./captures/"): Promise<MeshPair> {
    async function read(name: string): Promise<ArrayBuffer> {
      const path = `${baseUrl.replace(/\/$/, "")}/${code}/${name}`;
      const response = await fetch(path);
      if (!response.ok) throw new Error(`Cannot read ${path} (HTTP ${response.status})`);
      return response.arrayBuffer();
    }
    const [before, after, indices] = await Promise.all([
      read("before.f32"), read("after.f32"), read("indices.u16"),
    ]);
    return MeshPair.fromBuffers(code, before, after, indices);
  }

  static fromBuffers(code: ProjectionCode, before: ArrayBuffer, after: ArrayBuffer, indices: ArrayBuffer): MeshPair {
    const vertices = (buffer: ArrayBuffer, name: string) => littleEndian(buffer, 4, name,
      n => new Float32Array(n), (view, offset) => view.getFloat32(offset, true));
    return new MeshPair(code, vertices(before, "before.f32"), vertices(after, "after.f32"),
      littleEndian(indices, 2, "indices.u16", n => new Uint16Array(n),
        (view, offset) => view.getUint16(offset, true)));
  }

  #bin(value: number): number {
    return clamp(Math.floor((value + 1) * (BINS / 2)), 0, BINS - 1);
  }

  lookup(x: number, y: number): Lookup | null {
    const ideal = analyticRay(this.code, x, y);
    if (!ideal) return null;
    const candidates = this.#bins[this.#bin(y) * BINS + this.#bin(x)]!;
    for (const triangle of candidates) {
      const dx = x - triangle.x, dy = y - triangle.y;
      const u = triangle.uX * dx + triangle.uY * dy;
      const v = triangle.vX * dx + triangle.vY * dy;
      if (u < -INSIDE_TOLERANCE || v < -INSIDE_TOLERANCE || u + v > 1 + INSIDE_TOLERANCE) continue;
      const first = interpolation(this.before, triangle, u, v);
      if (!first) return null;
      const before = radiansBetween(first, ideal) * RAD_TO_DEG;
      const {id, beforeRatio, afterRatio} = triangle;
      if (!triangle.changed) return {x, y, triangle: id, before, after: before, beforeRatio, afterRatio};
      const next = interpolation(this.after, triangle, u, v);
      if (!next) return null;
      return {x, y, triangle: id, before, after: radiansBetween(next, ideal) * RAD_TO_DEG,
        beforeRatio, afterRatio};
    }
    return null;
  }

  rasterize(rect: ClipRect, width: number, height: number): Raster {
    return new Raster(this, rect, width, height);
  }

  /** Evaluate an existing pixel's triangle without searching other bins. */
  samplePattern(
    x: number, y: number, id: number, mode: PaintMode, center: Ray, sigmaRadians: number,
  ): number {
    let ray: Ray | null;
    if (mode === "ideal-pattern") {
      ray = analyticRay(this.code, x, y);
    } else {
      const triangle = this.#triangles[id]!;
      const dx = x - triangle.x, dy = y - triangle.y;
      const u = triangle.uX * dx + triangle.uY * dy;
      const v = triangle.vX * dx + triangle.vY * dy;
      ray = interpolation(mode === "before-pattern" ? this.before : this.after, triangle, u, v);
    }
    if (!ray) return 0;
    const distance = radiansBetween(ray, center) / sigmaRadians;
    return Math.exp(-0.5 * distance * distance);
  }

  triangleChanged(id: number): boolean {
    return this.#triangles[id]!.changed;
  }
}

const HEAT: readonly Color[] = [
  [15, 22, 43, 255], [53, 40, 100, 255], [110, 53, 126, 255],
  [183, 70, 116, 255], [234, 117, 82, 255], [251, 184, 96, 255], [252, 243, 181, 255],
];
const STAR: readonly Color[] = [
  [15, 22, 43, 255], [34, 49, 87, 255], [72, 104, 151, 255],
  [111, 176, 213, 255], [194, 237, 241, 255], [255, 253, 231, 255],
];
const ZERO: Color = HEAT[0]!;
const BETTER: Color = [85, 219, 226, 255];
const WORSE: Color = [255, 157, 89, 255];
const REVERSED: Color = [249, 119, 130, 255];

function blend(a: Color, b: Color, t: number): Color {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t, 255];
}

function ramp(colors: readonly Color[], unit: number): Color {
  const scale = clamp(unit, 0, 1) * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(scale));
  return blend(colors[index]!, colors[index + 1]!, scale - index);
}

export function errorColor(error: number, maxDegrees: number): Color {
  return ramp(HEAT, error / maxDegrees);
}

export function differenceColor(error: number, maxDegrees: number): Color {
  return blend(ZERO, error < 0 ? BETTER : WORSE, clamp(Math.abs(error) / maxDegrees, 0, 1));
}

function summarize(values: Float64Array): ErrorStats {
  if (values.length === 0) return {rms: NaN, median: NaN, p95: NaN, max: NaN};
  let squareSum = 0;
  for (const value of values) squareSum += value * value;
  values.sort();
  const percentile = (fraction: number) => values[Math.ceil(values.length * fraction) - 1]!;
  return {rms: Math.sqrt(squareSum / values.length), median: percentile(0.5),
    p95: percentile(0.95), max: values[values.length - 1]!};
}

type ClipTransform = (u: number, v: number) => [number, number];
type RimOptions = {width?: number; height?: number; minRadius?: number};

export function supportsRim(code: ProjectionCode): boolean {
  return code === "AIT" || code === "MOL" || code === "SIN" || code === "ZEA";
}

export function rasterizeRim(mesh: MeshPair, {width = 1440, height = 70, minRadius = 0.94}: RimOptions = {}) {
  if (!supportsRim(mesh.code)) throw new Error(`${mesh.code} has no circular clip rim`);
  if (!(minRadius >= 0 && minRadius < 1)) throw new Error("Invalid inner radius");
  const clipAt: ClipTransform = (u, v) => {
    const angle = 2 * Math.PI * (u === 1 ? 0 : u);
    const radius = 1 - (1 - minRadius) * v;
    const x = radius * Math.sin(angle), y = radius * Math.cos(angle);
    // Keep roundoff at the mathematical rim from crossing the domain check.
    return radius === 1 && x * x + y * y > 1
      ? [x * (1 - Number.EPSILON), y * (1 - Number.EPSILON)] : [x, y];
  };
  return {raster: new Raster(mesh, FULL_DOMAIN, width, height, clipAt), clipAt};
}

export class Raster {
  readonly #before: Float64Array;
  readonly #after: Float64Array;
  readonly #triangles: Int32Array;
  readonly #reversed: Uint8Array;
  readonly #statsBase: Omit<RasterStats, "before" | "after">;
  #stats: RasterStats | undefined;

  constructor(
    private readonly mesh: MeshPair, readonly rect: ClipRect,
    readonly width: number, readonly height: number,
    private readonly clipTransform?: ClipTransform,
  ) {
    const {left, right, bottom, top} = rect;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
      || width * height > 4_194_304 || ![left, right, bottom, top].every(Number.isFinite)
      || left >= right || bottom >= top) {
      throw new Error("Invalid raster bounds or dimensions");
    }
    const total = width * height;
    this.#before = new Float64Array(total);
    this.#after = new Float64Array(total);
    this.#triangles = new Int32Array(total).fill(-1);
    this.#reversed = new Uint8Array(total);
    const changed = new Set<number>();
    const beforeReversals = new Set<number>();
    const afterReversals = new Set<number>();
    let covered = 0, improved = 0, worse = 0;
    const dx = (right - left) / width;
    const dy = (top - bottom) / height;
    for (let row = 0; row < height; row++) {
      const rowCenter = row + 0.5;
      const mapY = top - rowCenter * dy;
      for (let col = 0; col < width; col++) {
        const colCenter = col + 0.5;
        let x = left + colCenter * dx, y = mapY;
        if (clipTransform) [x, y] = clipTransform(colCenter / width, rowCenter / height);
        const sample = mesh.lookup(x, y);
        if (!sample) continue;
        const i = row * width + col;
        const {before, after, triangle, beforeRatio, afterRatio} = sample;
        covered++;
        this.#before[i] = before;
        this.#after[i] = after;
        this.#triangles[i] = triangle;
        if (after < before) improved++;
        if (after > before) worse++;
        if (mesh.triangleChanged(triangle)) changed.add(triangle);
        if (beforeRatio < REVERSAL_CUTOFF) beforeReversals.add(triangle);
        if (afterRatio < REVERSAL_CUTOFF) afterReversals.add(triangle);
        this.#reversed[i] = Number(beforeRatio < REVERSAL_CUTOFF)
          + 2 * Number(afterRatio < REVERSAL_CUTOFF);
      }
    }
    this.#statsBase = {total, covered, improved, worse, unchanged: covered - improved - worse,
      changedTriangles: changed.size, beforeReversals: beforeReversals.size,
      afterReversals: afterReversals.size};
  }

  get stats(): RasterStats {
    if (!this.#stats) {
      const before = new Float64Array(this.#statsBase.covered);
      const after = new Float64Array(this.#statsBase.covered);
      let offset = 0;
      for (let i = 0; i < this.#triangles.length; i++) {
        if (this.#triangles[i] === -1) continue;
        before[offset] = this.#before[i]!;
        after[offset] = this.#after[i]!;
        offset++;
      }
      this.#stats = {...this.#statsBase, before: summarize(before), after: summarize(after)};
    }
    return this.#stats;
  }

  lookup(x: number, y: number): Lookup | null {
    return this.mesh.lookup(x, y);
  }

  paint(mode: PaintMode, {maxDegrees = 2, pattern}: PaintOptions = {}): ImageData {
    if (!(maxDegrees > 0) || !Number.isFinite(maxDegrees)) throw new Error("Invalid color scale");
    const isPattern = mode.endsWith("-pattern");
    const center = isPattern && pattern ? analyticRay(this.mesh.code, pattern.x, pattern.y) : null;
    const sigma = pattern ? pattern.sigmaDegrees / RAD_TO_DEG : NaN;
    if (isPattern && (!center || !(sigma > 0) || !Number.isFinite(sigma))) {
      throw new Error("Choose a pattern center in the projection domain and a positive width");
    }
    const image = new ImageData(this.width, this.height);

    // Reuse a color table across the pixels. Clamp saturated values explicitly
    // so the legend and the fastest rendering path use the same linear scale.
    const steps = 1024;
    const table = new Uint8ClampedArray((steps + 1) * 4);
    for (let i = 0; i <= steps; i++) {
      const unit = i / steps;
      const color = isPattern ? ramp(STAR, unit)
        : mode === "difference" ? differenceColor(2 * unit - 1, 1)
        : mode.endsWith("-reversals") ? (i ? REVERSED : ZERO) : errorColor(unit, 1);
      table.set(color, i * 4);
    }
    const dx = (this.rect.right - this.rect.left) / this.width;
    const dy = (this.rect.top - this.rect.bottom) / this.height;
    for (let i = 0; i < this.#triangles.length; i++) {
      const id = this.#triangles[i]!;
      if (id === -1) continue;
      let unit: number;
      switch (mode) {
        case "before": unit = this.#before[i]! / maxDegrees; break;
        case "after": unit = this.#after[i]! / maxDegrees; break;
        case "difference": unit = 0.5 + 0.5 * (this.#after[i]! - this.#before[i]!) / maxDegrees; break;
        case "before-reversals": unit = this.#reversed[i]! & 1; break;
        case "after-reversals": unit = this.#reversed[i]! >> 1; break;
        default: {
          const colCenter = i % this.width + 0.5;
          const rowCenter = Math.floor(i / this.width) + 0.5;
          let x = this.rect.left + colCenter * dx, y = this.rect.top - rowCenter * dy;
          if (this.clipTransform) {
            [x, y] = this.clipTransform(colCenter / this.width, rowCenter / this.height);
          }
          unit = this.mesh.samplePattern(x, y, id, mode, center!, sigma);
        }
      }
      const color = Math.round(clamp(unit, 0, 1) * steps) * 4;
      const pixel = i * 4;
      image.data[pixel] = table[color]!;
      image.data[pixel + 1] = table[color + 1]!;
      image.data[pixel + 2] = table[color + 2]!;
      image.data[pixel + 3] = 255;
    }
    return image;
  }
}
