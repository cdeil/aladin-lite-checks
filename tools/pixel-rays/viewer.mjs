import fs from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
const { R, I } = process.env;
const { startViewer, crop, redSpotMetrics } = await import(join(R, "tools/capture/viewer.mjs"));
const { PNG } = await import(join(R, "node_modules/pngjs/lib/png.js"));
const [code = "AIT", sizes = "both"] = process.argv.slice(2);
const scene = code === "AIT" ? "fixture" : code;
const folder = join(I, "viewer");
await fs.mkdir(folder, { recursive: true });
for (const [dest, src] of Object.entries({
  before: join(I, "controls/before"),
  after: join(I, "controls/candidate"),
  candidate: join(I, "tree"),
  [scene]: join(I, "controls", scene),
})) {
  const target = join(folder, dest);
  try {
    await fs.symlink(src, target);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    assert.equal(await fs.readlink(target), src);
  }
}
const out = join(I, "results", code);
await fs.mkdir(out, { recursive: true });
const spots = JSON.parse(await fs.readFile(join(folder, scene, "spots.json"), "utf8"));
const viewer = await startViewer(folder);
const tags = ["before", "after", "candidate"];
const names = ["stock", "shared", "inverse"];
const order = [
  [0, 1, 2],
  [2, 1, 0],
  [1, 2, 0],
  [0, 2, 1],
  [2, 0, 1],
  [1, 0, 2],
];
const protocol = { drawsPerBatch: 16, drawBatches: 3, warmup: 2 };
const output = { code, browser: viewer.browserInfo, protocol, order, cases: [], timing: [] };
async function set(page, timer) {
  await page.bringToFront();
  await page.evaluate(
    ({ code, timer }) => {
      window.viewer.setProjection(code === "STG" ? "TAN" : "STG");
      window.meshCapture.begin(timer);
      window.viewer.setProjection(code);
      window.viewer.setZoomFactor(1);
    },
    { code, timer },
  );
  await page.waitForFunction(() => window.meshCapture.hasDraw(), null, { timeout: 10000 });
  return page.evaluate(() => window.meshCapture.take());
}
function stats(data) {
  const values = data.slice().sort((x, y) => x - y);
  const quantile = (q) => {
    const i = q * (values.length - 1);
    return values[Math.floor(i)] * (1 - (i % 1)) + values[Math.ceil(i)] * (i % 1);
  };
  return { q1: quantile(0.25), median: quantile(0.5), q3: quantile(0.75) };
}
async function images(page, name, selected, rotated = false) {
  await page.bringToFront();
  if (rotated) {
    await page.evaluate((spot) => {
      window.viewer.gotoRaDec(spot.longitude - 7, spot.latitude + 2);
      window.viewer.setRotation(36);
      window.viewer.setFoV(162);
    }, selected[0]);
    await page.waitForTimeout(300);
  }
  const centers = await page.evaluate(
    (spots) =>
      spots.map((spot) => Array.from(window.viewer.world2pix(spot.longitude, spot.latitude))),
    selected,
  );
  const im = PNG.sync.read(await page.screenshot());
  for (const [j, spot] of selected.entries()) {
    const center = centers[j].map((v) => v * viewer.scale);
    if (!rotated) {
      const aspect = code === "AIT" || code === "MOL" ? 2 : 1;
      assert(Math.abs(center[0] - (im.width / 2) * (1 + spot.x)) < 0.01);
      assert(Math.abs(center[1] - (im.height / 2 - ((im.width / 2) * spot.y) / aspect)) < 0.01);
    }
    const size = code === "MER" ? 48 : 96;
    const { region, center: expected } = crop(im, center, size);
    const metrics = redSpotMetrics(region, expected);
    const id = spot.id + (rotated ? "-rotated" : "");
    const file = id + "-" + name + ".png";
    await fs.writeFile(join(out, file), PNG.sync.write(region));
    output.cases.push({ id, name, center, expected, metrics, file });
  }
}
try {
  const pages = [];
  for (const [i, variant] of tags.entries()) {
    const page = await viewer.open(variant, scene);
    await set(page);
    await page.waitForLoadState("networkidle");
    if (sizes !== "small") await images(page, names[i], spots);
    pages.push(page);
  }
  for (const [width, height] of sizes === "small"
    ? [[320, 190]]
    : sizes === "large"
      ? [[1600, 950]]
      : [
          [1600, 950],
          [320, 190],
        ]) {
    for (const page of pages) await page.setViewportSize({ width, height });
    await pages[0].waitForTimeout(150);
    const values = [[], [], []],
      counts = [];
    for (const row of order)
      for (const i of row) {
        const raw = await set(pages[i], protocol);
        const b = raw.benchmark;
        assert.deepEqual(b.errors, []);
        assert(b.sameTarget);
        assert.deepEqual(b.size, [2 * width, 2 * height]);
        if (i === 2) assert.equal(b.count, 3);
        if (!counts[i]) counts[i] = b.count;
        assert.equal(counts[i], b.count);
        values[i].push(...b.values);
      }
    const result = {
      width: 2 * width,
      height: 2 * height,
      counts,
      values,
      stats: values.map(stats),
    };
    output.timing.push(result);
    console.log(
      code,
      result.width,
      result.stats.map((x) => +x.median.toFixed(5)),
    );
  }
  if (code === "AIT" && sizes !== "small") {
    for (const [i, page] of pages.entries()) {
      await page.setViewportSize({ width: 1600, height: 950 });
      await page.waitForTimeout(150);
      await set(page);
      await images(page, names[i], [spots[0]], true);
    }
  }
  assert.deepEqual(viewer.errors, []);
  for (const page of pages) await page.close();
  await fs.writeFile(join(out, "viewer.json"), JSON.stringify(output, null, 2) + "\n");
} finally {
  await viewer.close();
}
