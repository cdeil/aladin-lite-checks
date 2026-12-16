import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { check, MODES, checkQuality } from "./scene.mjs";

const [
  folder = join(homedir(), "data", "aladin-lite-checks", "tasks", "bench-results", "aligned"),
] = process.argv.slice(2);
const w = 1280,
  h = w / 2;
const info = JSON.parse(await readFile(join(folder, "quality.json"), "utf8"));
checkQuality(info, "aligned");
function compare(a, b) {
  check(a.length === w * h * 4 && b.length === a.length, "Bad dimensions");
  let n = 0,
    mask = 0,
    peak = 0,
    worstAt = null;
  const diffs = [0, 0, 0, 0];
  const colors = new Set();
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] !== b[i + 3]) mask++;
    if (!a[i + 3] || !b[i + 3]) continue;
    n++;
    colors.add(a[i + 1]);
    const d = Math.max(
      Math.abs(a[i] - b[i]),
      Math.abs(a[i + 1] - b[i + 1]),
      Math.abs(a[i + 2] - b[i + 2]),
    );
    diffs[Math.min(3, d)]++;
    if (d > peak) {
      peak = d;
      worstAt = [(i / 4) % w, Math.floor(i / (4 * w))];
    }
  }
  check(colors.size > 100 && n > w * h * 0.7, "Image appears empty or constant");
  return { n, mask, exact: diffs[0], one: diffs[1], two: diffs[2], more: diffs[3], peak, worstAt };
}
const measurements = [];
for (const mode of MODES) {
  const values = {};
  for (const api of ["gl", "gpu"]) {
    const load = (ext) => readFile(join(folder, [api, w, mode, 4, ext].join(".")));
    values[api] = { multi: await load("rgb"), single: await load("fused") };
  }
  const { gl, gpu } = values;
  const row = {
    mode,
    w,
    h,
    gl: compare(gl.multi, gl.single),
    gpu: compare(gpu.multi, gpu.single),
    crossSingle: compare(gl.single, gpu.single),
    crossMulti: compare(gl.multi, gpu.multi),
  };
  console.log(
    mode,
    "GL/GPU/cross single peak",
    row.gl.peak,
    row.gpu.peak,
    row.crossSingle.peak,
    "over 2",
    row.gl.more,
    row.gpu.more,
    row.crossSingle.more,
    "mask",
    row.gl.mask,
    row.gpu.mask,
    row.crossSingle.mask,
  );
  measurements.push(row);
}
await writeFile(
  join(folder, "fusion-" + w + ".json"),
  JSON.stringify(measurements, null, 2) + "\n",
);
