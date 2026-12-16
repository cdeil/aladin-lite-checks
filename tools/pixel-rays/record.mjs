import fs from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const { R, I } = process.env;
const codes = ["AIT", "MOL", "SIN", "ZEA", "MER", "TAN", "STG"];
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const base = read(join(R, "public/checks/projection-mesh/captures/manifest.json"));
const root = join(I, "controls");
const revisions = {};
for (const [role, id] of [
  ["before", "before"],
  ["candidate", "after"],
]) {
  const sha = fs.readFileSync(join(root, role, "revision"), "utf8").trim();
  assert.equal(sha, base.revisions[id]);
  revisions[id] = sha;
}
const radial = read(join(I, "chromium-profile-ALL.json"));
const names = ["stock", "shared", "inverse"];
const record = {
  revisions,
  viewer: null,
  directions: null,
  protocol: null,
  projections: [],
  samples: [],
};
for (const code of codes) {
  const results = join(I, "results", code);
  const viewer = read(join(results, "viewer.json"));
  const check = read(join(I, "chromium-allpixels-" + code + ".json"));
  const spots = read(join(root, code === "AIT" ? "fixture" : code, "spots.json"));
  const mesh = base.mesh[code];
  const frames = viewer.timing;
  if (!record.viewer) {
    record.viewer = viewer.browser;
    record.directions = { engine: "Chromium", version: check.version };
    record.protocol = { ...viewer.protocol, order: viewer.order };
  }
  assert.deepEqual(viewer.browser, record.viewer);
  assert.deepEqual(record.protocol, { ...viewer.protocol, order: viewer.order });
  assert.equal(record.directions.version, check.version);
  assert.deepEqual(
    check.data.map((v) => v.mode),
    ["before", "after", "inverse"],
  );
  assert.deepEqual(
    frames.map((f) => [f.width, f.height]),
    [
      [3200, 1900],
      [640, 380],
    ],
  );
  for (const f of frames) {
    assert.deepEqual(f.counts, [mesh.before.triangles * 3, mesh.after.triangles * 3, 3]);
    assert(f.values.every((v) => v.length === viewer.protocol.drawBatches * viewer.order.length));
  }
  const bytes = [mesh.before, mesh.after].map((m) => m.vertexBytes + m.indexBytes);
  bytes.push(3 * 20 + 3 * 2);
  const stats = check.data.map((v, k) => {
    assert(v.code === code && v.step === 1 && v.w === 3200 && v.valid === v.all.n + v.missing);
    const profile = radial.data.find((row) => row.code === code && row.mode === v.mode);
    assert(profile.w === 640 && profile.radii.length === 50 && profile.radii.every((r) => r.n > 0));
    const bins = profile.radii.map((r) => r.rms);
    return {
      bins,
      rms: v.all.rms,
      peak: v.all.peak,
      rim: v.rim.rms,
      center: v.center.rms,
      missing: v.missing,
      extra: v.extra,
      fold: v.fold,
      bytes: bytes[k],
      big: frames[0].stats[k],
      small: frames[1].stats[k],
      bigMs: frames[0].values[k],
      smallMs: frames[1].values[k],
    };
  });
  const { w, h, valid } = check.data[0];
  record.projections.push({ code, w, h, valid, stats });
  for (const id of new Set(viewer.cases.map((v) => v.id))) {
    const spot = spots.find((v) => v.id === id.replace("-rotated", ""));
    const shots = names.map((name) => {
      const item = viewer.cases.find((v) => v.id === id && v.name === name);
      const png = fs.readFileSync(join(results, item.file));
      const size = png.readUInt32BE(16);
      assert(size === png.readUInt32BE(20));
      return { size, expected: item.expected, metrics: item.metrics, png: png.toString("base64") };
    });
    const title = id.endsWith("-rotated")
      ? "Rotated and zoomed"
      : spot.title.replace(code + " ", "");
    record.samples.push({
      code,
      id,
      title,
      longitude: spot.longitude,
      latitude: spot.latitude,
      sigma: spot.sigmaDegrees,
      x: spot.x,
      y: spot.y,
      shots,
    });
  }
}
fs.writeFileSync(process.argv[2], JSON.stringify(record, null, 2) + "\n");
console.log(
  record.projections.length + " projections, " + record.samples.length + " source comparisons",
);
