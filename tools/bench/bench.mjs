import {
  MODES,
  MAX_LAYERS,
  FRAMES,
  useLongBatch,
  geometry,
  cameras,
  check,
  yieldBrowser,
} from "./scene.mjs";
import { webgl } from "./gl.mjs";
import { webgpu } from "./gpu.mjs";

function shuffled(items, seed) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(((i + 1) * seed) / 4294967296);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function run({
  api,
  quality,
  filter,
  aligned,
  long,
  widths,
  seed,
  warmup,
  samples,
  timers,
}) {
  if (long) useLongBatch();
  check(crossOriginIsolated, "Need a cross-origin isolated page");
  const meshes = {};
  for (const mode of MODES) meshes[mode] = await geometry(mode);
  const backend = await (api === "gl" ? webgl : webgpu)(meshes, quality, filter, aligned);
  const result = { api, filter, probes: [], info: backend.info, batchSize: FRAMES, seed, rows: [] };
  const combos = MODES.flatMap((mode) =>
    aligned
      ? [false, true].map((fused) => ({ mode, layers: MAX_LAYERS, fused }))
      : [1, MAX_LAYERS].map((layers) => ({ mode, layers })),
  );
  const pose = (layers, angle) => cameras(backend.stride, layers, angle, 0.011, aligned);
  for (const w of widths) {
    const h = w / 2;
    if (quality) {
      for (const diag of aligned ? [false] : [false, true]) {
        const scene = backend.size(w, h, diag);
        for (const { mode, layers, fused } of combos) {
          if (diag && layers !== 1) continue;
          const array = await scene.image(mode, layers, pose(layers, 0), fused);
          const path = ["image", w, mode, layers, diag ? "dir" : fused ? "fused" : "rgb"].join("/");
          check((await fetch(path, { method: "POST", body: array })).ok, "Image transfer failed");
        }
        scene.destroy();
      }
      continue;
    }
    const scene = backend.size(w, h);
    // Outside timed samples, read all stores of a six-frame pan.
    await scene.batch("analytic", 1, cameras(backend.stride, 1, 0.07, 0.16));
    const pixels = await scene.probes();
    check(
      pixels.every((rgba) => rgba[3] === 255) &&
        new Set(pixels.map((x) => x.join(","))).size === FRAMES,
      "Stale frame",
    );
    result.probes.push({ w, pixels });
    // Warm up both pipelines before randomising the order of the measured cases.
    // A fixed preconditioning load limits clock-boost effects on short tests.
    for (let i = 0; i < (long ? 6 : 24); i++)
      for (const mode of MODES) {
        await scene.batch(
          mode,
          MAX_LAYERS,
          pose(MAX_LAYERS, i * 0.03),
          false,
          aligned && i % 2 === 1,
        );
      }
    const workload = [...combos, { mode: "clear", layers: 0 }, { mode: "sync", layers: 0 }];
    const rows = workload.map((x) => ({ ...x, w, h, wall: [], gpu: [], record: [] }));
    for (const timer of backend.info.timer && timers > 0 ? [false, true] : [false]) {
      const count = timer ? timers : samples;
      const active = timer ? rows.filter((x) => x.mode !== "sync") : rows;
      for (let j = -warmup; j < count; j++) {
        for (const row of shuffled(active, seed + 43 * j + 173 * w)) {
          const { mode, layers } = row;
          const angle = (j + seed) * 0.073;
          const sample = await scene.batch(mode, layers, pose(layers, angle), timer, row.fused);
          if (j < 0) continue;
          if (timer) row.gpu.push(sample.gpu);
          else {
            row.wall.push(sample.wall);
            row.record.push(sample.record);
          }
        }
      }
    }
    result.rows.push(...rows);
    scene.destroy();
  }
  await yieldBrowser();
  backend.verify();
  return result;
}
