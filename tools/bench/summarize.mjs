import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";
import { check } from "./scene.mjs";

const [
  folder = join(homedir(), "data", "aladin-lite-checks", "tasks", "bench-results", "nearest"),
  job = "timing",
] = process.argv.slice(2);
const { runs, pairs, timers, samples, filter } = JSON.parse(
  await readFile(join(folder, job + ".json"), "utf8"),
);
check(runs.length === pairs * 2, "Incomplete sessions");
check(new Set(runs.map((s) => s.browser)).size === 1, "Browser version changed");
const gl = runs.filter((s) => s.api === "gl"),
  gpu = runs.filter((s) => s.api === "gpu");
check(gl.length === pairs && gpu.length === pairs, "Both APIs required");
for (let i = 0; i < pairs; i++) {
  check(
    gl[i].seed === gpu[i].seed && gl[i].filter === filter && gpu[i].filter === filter,
    "Unpaired sessions",
  );
  for (const entry of gl[i].probes) {
    const { pixels } = gpu[i].probes.find((p) => p.w === entry.w);
    for (const [j, color] of entry.pixels.entries()) {
      check(
        color.every((v, k) => Math.abs(v - pixels[j][k]) <= 1),
        "Frame-store probe mismatch",
      );
    }
  }
  for (const s of [gl[i], gpu[i]])
    for (const key of ["renderer", "vendor", "architecture", "isFallbackAdapter", "stride"]) {
      const other = s.api === "gl" ? gl : gpu;
      check(s.info[key] === other[0].info[key], "Adapter changed between sessions");
    }
}
function quantile(raw, q) {
  const values = raw.slice().sort((a, b) => a - b);
  check(values.length && values.every((x) => Number.isFinite(x) && x >= 0), "Invalid values");
  const i = (values.length - 1) * q;
  return values[Math.floor(i)] * (1 - (i % 1)) + values[Math.ceil(i)] * (i % 1);
}
const med = (values) => quantile(values, 0.5);
const spread = (values) => ({
  q1: quantile(values, 0.25),
  median: med(values),
  q3: quantile(values, 0.75),
});
function samplesOf(group, w, mode, layers, key, fused = false) {
  return group.map((s) => {
    const row = check(
      s.rows.find(
        (r) => r.w === w && r.mode === mode && r.layers === layers && !!r.fused === fused,
      ),
      "Missing case",
    );
    const values = row[key];
    check(values.length === (key === "gpu" ? timers : samples), "Wrong sample count");
    const batchSize = mode === "sync" ? 1 : s.batchSize;
    return med(values) / batchSize;
  });
}
function ratio(a, b) {
  return spread(a.map((x, i) => x / b[i]));
}
const summary = [];
for (const { w, h, mode, layers, fused = false } of gl[0].rows) {
  const entry = { w, h, mode, layers, fused };
  for (const [api, group] of [
    ["gl", gl],
    ["gpu", gpu],
  ]) {
    const values = (key) => samplesOf(group, w, mode, layers, key, fused);
    const wall = values("wall");
    entry[api] = { wall: spread(wall), record: spread(values("record")) };
    if (timers > 0 && mode !== "sync" && group.every((s) => s.info.timer))
      entry[api].timer = spread(values("gpu"));
    if (layers) entry[api].vsBase = ratio(wall, samplesOf(group, w, "base", layers, "wall", fused));
    if (fused) {
      entry[api].fusion = ratio(wall, samplesOf(group, w, mode, layers, "wall"));
      if (entry[api].timer) {
        const single = values("gpu");
        const multi = samplesOf(group, w, mode, layers, "gpu");
        // A zero session median is below the available timer resolution.
        if (single.every((x) => x > 0) && multi.every((x) => x > 0))
          entry[api].fusionTimer = ratio(single, multi);
      }
    }
  }
  const both = [gl, gpu].map((group) => samplesOf(group, w, mode, layers, "wall", fused));
  entry.gpuOverGl = ratio(both[1], both[0]);
  entry.pairedRatios = both[1].map((x, i) => x / both[0][i]);
  summary.push(entry);
}
const us = (spread) => (spread ? Math.round(spread.median * 1000) : "-");
console.log(
  "w mode layers | wall µs GL GPU | GPU/GL median q1 q3 | vs base GL GPU | timer µs GL GPU | record µs GL GPU",
);
for (const row of summary) {
  const { w, mode, layers, gl, gpu, gpuOverGl: r } = row;
  const ratioText = (x) => x.toFixed(3);
  console.log(
    w,
    mode + (row.fused ? "*" : ""),
    layers,
    "|",
    us(gl.wall),
    us(gpu.wall),
    "|",
    ...[r.median, r.q1, r.q3].map(ratioText),
    "|",
    gl.vsBase ? ratioText(gl.vsBase.median) : "-",
    gpu.vsBase ? ratioText(gpu.vsBase.median) : "-",
    "|",
    us(gl.timer),
    us(gpu.timer),
    "|",
    us(gl.record),
    us(gpu.record),
  );
  if (row.fused)
    console.log(
      "  fused/unfused wall GL GPU / timer GL GPU",
      ...[gl.fusion, gpu.fusion, gl.fusionTimer, gpu.fusionTimer].map((x) =>
        x ? ratioText(x.median) : "-",
      ),
    );
}
await writeFile(join(folder, job + "-summary.json"), JSON.stringify(summary, null, 2) + "\n");
