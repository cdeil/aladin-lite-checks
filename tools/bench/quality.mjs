import { hammer, faceAt } from "./projection.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { MODES, check, checkQuality } from "./scene.mjs";

const [
  folder = join(homedir(), "data", "aladin-lite-checks", "tasks", "bench-results", "nearest"),
] = process.argv.slice(2);
const w = 1280,
  h = w / 2;
const count = w * h;
const info = JSON.parse(await readFile(join(folder, "quality.json"), "utf8"));
checkQuality(info, "independent");
const { filter } = info;
const DEG = 180 / Math.PI;

// Pixel centre at texture coordinate (i+0.5)/512. Clamp at the edges.
function ramp(u) {
  const x = Math.min(511, Math.max(0, u * 512 - 0.5));
  if (filter === "nearest") return Math.min(511, Math.floor(u * 512)) >> 1;
  const i = Math.floor(x);
  return (i >> 1) + (i % 2) * (x - i);
}
const rotations = Array.from({ length: 4 }, (_, k) => [
  Math.cos(0.71 * k),
  Math.sin(0.71 * k),
  Math.cos(0.22 * k),
  Math.sin(0.22 * k),
]);
function reference(d, layers) {
  const [x, y, z] = d;
  const rgb = [0, 0, 0];
  let edge = false;
  for (let k = 0; k < layers; k++) {
    const [c, s, ca, sa] = rotations[k];
    const z1 = sa * y + ca * z;
    const [face, u, v] = faceAt(c * x + s * z1, ca * y - sa * z, c * z1 - s * x);
    edge ||= Math.min(u, v, 1 - u, 1 - v) < 0.001;
    const color = [
      12 + 20 * ((face + k * 5) % 12),
      k & 1 ? 255 - ramp(u) : ramp(u),
      k & 2 ? 255 - ramp(v) : ramp(v),
    ];
    for (let i = 0; i < 3; i++) rgb[i] = Math.round((k * rgb[i] + color[i]) / (k + 1));
  }
  return { rgb, edge };
}
// Validate the reference with known HEALPix cell centres and east/west consistency.
for (let id = 0; id < 12; id++) {
  const zone = 1 - (id >> 2);
  const lon = (((id & 3) + Math.abs(zone) / 2) * Math.PI) / 2;
  const c = Math.sqrt(1 - (4 * zone * zone) / 9);
  const [i, u, v] = faceAt(c * Math.sin(lon), (zone * 2) / 3, c * Math.cos(lon));
  check(i === id && Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) < 1e-12, "Bad HPX centre");
}
function direction(data, i) {
  const x = data[i],
    y = data[i + 1],
    z = data[i + 2];
  const n = Math.hypot(x, y, z);
  check(Math.abs(n - 1) < 0.0001, "Non-unit direction " + n);
  return [x / n, y / n, z / n];
}
function separation(a, b) {
  return 2 * DEG * Math.asin(Math.min(1, 0.5 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
}
function stats(maxSize) {
  const errors = new Float64Array(maxSize);
  let n = 0,
    squares = 0,
    peak = -1,
    worstAt = null;
  return {
    add(value, j) {
      check(n < maxSize, "Region exceeds preallocation");
      errors[n++] = value;
      squares += value ** 2;
      if (value > peak) {
        peak = value;
        worstAt = [j % w, Math.floor(j / w)];
      }
    },
    finish() {
      check(n > 0, "Missing region");
      const ordered = errors.subarray(0, n).sort();
      return {
        n,
        rms: Math.sqrt(squares / n),
        p95: ordered[Math.ceil(n * 0.95) - 1],
        p99: ordered[Math.ceil(n * 0.99) - 1],
        peak,
        worstAt,
      };
    },
  };
}
function delta(a, i, b, k) {
  return Math.max(
    Math.abs(a[i] - b[k]),
    Math.abs(a[i + 1] - b[k + 1]),
    Math.abs(a[i + 2] - b[k + 2]),
  );
}
function quantization() {
  const hist = new Float64Array(256);
  let n = 0,
    offEdge = 0,
    max = 0,
    worstAt = null;
  return {
    add(value, j, edge) {
      hist[value]++;
      n++;
      if (value > 2 && !edge) offEdge++;
      if (value > max) {
        max = value;
        worstAt = [j % w, Math.floor(j / w)];
      }
    },
    finish() {
      return {
        n,
        exact: hist[0],
        one: hist[1],
        two: hist[2],
        more: n - hist[0] - hist[1] - hist[2],
        offEdge,
        max,
        worstAt,
      };
    },
  };
}
async function load(mode, api, layers, type) {
  const block = await readFile(join(folder, [api, w, mode, layers, type].join(".")));
  const Constructor = type === "dir" ? Float32Array : Uint8Array;
  check(block.length === 4 * count * Constructor.BYTES_PER_ELEMENT, "Bad image size");
  return new Constructor(block.buffer, block.byteOffset, 4 * count);
}
async function measure(mode) {
  const data = [];
  for (const api of ["gl", "gpu"])
    data.push({
      api,
      dir: await load(mode, api, 1, "dir"),
      one: await load(mode, api, 1, "rgb"),
      four: await load(mode, api, 4, "rgb"),
      missed: 0,
      extra: 0,
      errors: {
        domain: stats(count),
        center: stats(count / 4),
        rim: stats(count / 8),
        cap: stats(count / 32),
      },
      color: { one: quantization(), four: quantization() },
    });
  const dir = stats(count),
    one = quantization(),
    four = quantization();
  let domain = 0,
    maskDifferences = 0;
  for (let j = 0; j < count; j++) {
    const i = 4 * j,
      X = (2 * ((j % w) + 0.5)) / w - 1,
      Y = 1 - (2 * (Math.floor(j / w) + 0.5)) / h,
      r = Math.hypot(X, Y);
    const inside = r <= 1;
    const ideal = inside ? hammer(X, Y) : null;
    if (inside) domain++;
    const rays = [];
    const near = [false, false];
    for (const entry of data) {
      const covered = entry.dir[i + 3] !== 0;
      check(
        entry.one[i + 3] === (covered ? 255 : 0) && entry.four[i + 3] === (covered ? 255 : 0),
        "Coverage mismatch at " + j,
      );
      if (!covered) {
        if (inside) entry.missed++;
        continue;
      }
      if (!inside) entry.extra++;
      const d = direction(entry.dir, i);
      rays.push(d);
      if (inside) {
        const err = separation(ideal, d);
        const { domain, center, rim, cap } = entry.errors;
        domain.add(err, j);
        if (r < 0.5) center.add(err, j);
        if (r >= 0.94) rim.add(err, j);
        if (Math.abs(ideal[1]) >= Math.sin(85 / DEG)) cap.add(err, j);
      }
      // Use the measured ray to separate texel addressing from geometry error.
      const a = reference(d, 1);
      const b = reference(d, 4);
      entry.color.one.add(delta(a.rgb, 0, entry.one, i), j, a.edge);
      entry.color.four.add(delta(b.rgb, 0, entry.four, i), j, b.edge);
      near[0] ||= a.edge;
      near[1] ||= b.edge;
    }
    if (rays.length === 1) maskDifferences++;
    if (rays.length === 2) {
      dir.add(separation(rays[0], rays[1]), j);
      one.add(delta(data[0].one, i, data[1].one, i), j, near[0]);
      four.add(delta(data[0].four, i, data[1].four, i), j, near[1]);
    }
  }
  const finish = (table) =>
    Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v.finish()]));
  return {
    mode,
    w,
    h,
    domain,
    filter,
    measurements: data.map(({ api, missed, extra, errors, color }) => ({
      api,
      missed,
      extra,
      errors: finish(errors),
      color: finish(color),
    })),
    cross: { maskDifferences, dir: dir.finish(), one: one.finish(), four: four.finish() },
  };
}
const results = [];
for (const mode of MODES) {
  const row = await measure(mode);
  results.push(row);
  const { cross: c } = row;
  for (const m of row.measurements)
    console.log(
      mode,
      m.api,
      "miss",
      m.missed,
      "extra",
      m.extra,
      "deg rms/rim/peak",
      m.errors.domain.rms.toPrecision(4),
      m.errors.rim.rms.toPrecision(4),
      m.errors.domain.peak.toPrecision(4),
      "RGB >2 away from edge",
      m.color.one.offEdge,
      m.color.four.offEdge,
    );
  console.log(
    "cross-API masks",
    c.maskDifferences,
    "peak deg",
    c.dir.peak.toPrecision(4),
    "RGB >2",
    c.one.more,
    c.four.more,
  );
}
await writeFile(join(folder, "quality-" + w + ".json"), JSON.stringify(results, null, 2) + "\n");
