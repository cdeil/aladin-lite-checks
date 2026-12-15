import {MeshPair, FULL_DOMAIN, PROJECTIONS, analyticRay, projectionAspectRatio} from "./engine.ts";
import type {ProjectionCode} from "./engine.ts";

const CAPTURES = new URL("../../public/checks/hips-rim/captures/", import.meta.url);

function captureFile(code: ProjectionCode, name: string) {
  return Bun.file(new URL(`${code}/${name}`, CAPTURES));
}

export async function readCapture(code: ProjectionCode): Promise<MeshPair> {
  const [before, after, indices] = await Promise.all([
    captureFile(code, "before.f32").arrayBuffer(),
    captureFile(code, "after.f32").arrayBuffer(),
    captureFile(code, "indices.u16").arrayBuffer(),
  ]);
  return MeshPair.fromBuffers(code, before, after, indices);
}

export async function interiorVertexAgreement(code: ProjectionCode, tag: "before" | "after") {
  const vertices = new DataView(await captureFile(code, `${tag}.f32`).arrayBuffer());
  let checked = 0;
  let maxDegrees = 0;
  for (let offset = 0; offset < vertices.byteLength; offset += 20) {
    const x = vertices.getFloat32(offset, true);
    const y = vertices.getFloat32(offset + 4, true);
    // Leave room for the mesh retry and the singular boundary.
    if (x * x + y * y > 0.98 * 0.98) continue;
    const ray = analyticRay(code, x, y);
    if (!ray) throw new Error(`Invalid interior vertex in ${code}`);
    const X = vertices.getFloat32(offset + 8, true);
    const Y = vertices.getFloat32(offset + 12, true);
    const Z = vertices.getFloat32(offset + 16, true);
    const length = Math.hypot(X, Y, Z);
    const chord = Math.hypot(X / length - ray[0], Y / length - ray[1], Z / length - ray[2]);
    maxDegrees = Math.max(maxDegrees, 2 * Math.asin(Math.min(1, chord / 2)) * 180 / Math.PI);
    checked++;
  }
  return {checked, maxDegrees};
}

function denseSummary(mesh: MeshPair, width: number, height: number) {
  let domainCenters = 0, covered = 0, beforeSquares = 0, afterSquares = 0;
  let beforePeak = {degrees: 0, x: 0, y: 0};
  let afterPeak = {degrees: 0, x: 0, y: 0};
  for (let row = 0; row < height; row++) {
    const y = 1 - 2 * (row + 0.5) / height;
    for (let col = 0; col < width; col++) {
      const x = 2 * (col + 0.5) / width - 1;
      if (!analyticRay(mesh.code, x, y)) continue;
      domainCenters++;
      const sample = mesh.lookup(x, y);
      if (!sample) continue;
      covered++;
      const {before, after} = sample;
      beforeSquares += before ** 2;
      afterSquares += after ** 2;
      if (before > beforePeak.degrees) beforePeak = {degrees: before, x, y};
      if (after > afterPeak.degrees) afterPeak = {degrees: after, x, y};
    }
  }
  return {domainCenters, covered, before: {rms: Math.sqrt(beforeSquares / covered), peak: beforePeak},
    after: {rms: Math.sqrt(afterSquares / covered), peak: afterPeak}};
}

if (import.meta.main) {
  const width = Number(process.argv[2] ?? "640");
  const dense = process.argv.includes("--dense");
  const maxWidth = dense ? 4096 : 2048;
  if (!Number.isInteger(width) || width < 2 || width > maxWidth) {
    throw new Error(`Width must be an integer from 2 to ${maxWidth}`);
  }
  for (const code of PROJECTIONS) {
    const mesh = await readCapture(code);
    const height = Math.round(width / projectionAspectRatio(code));
    if (dense) {
      console.log(JSON.stringify({code, width, height, ...mesh.stats, ...denseSummary(mesh, width, height)}));
      continue;
    }
    const grid = mesh.rasterize(FULL_DOMAIN, width, height).stats;
    let domainCenters = 0;
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        if (analyticRay(code, 2 * (col + 0.5) / width - 1, 1 - 2 * (row + 0.5) / height)) {
          domainCenters++;
        }
      }
    }
    const [before, after] = await Promise.all([
      interiorVertexAgreement(code, "before"), interiorVertexAgreement(code, "after"),
    ]);
    console.log(JSON.stringify({code, width, height, domainCenters, ...mesh.stats, grid,
      interiorVertices: {before, after}}));
  }
}
