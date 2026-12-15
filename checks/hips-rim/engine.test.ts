import {expect, test} from "bun:test";
import {FULL_DOMAIN, MeshPair, PROJECTIONS, analyticRay, projectionAspectRatio, rasterizeRim, supportsRim} from "./engine.ts";
import type {ProjectionCode} from "./engine.ts";
import {interiorVertexAgreement, readCapture} from "./measure.ts";

// Forward formulas written in terms of a sky ray, independent of the inverses.
function forward(code: ProjectionCode, [X, Y, Z]: readonly number[]): [number, number] {
  const longitude = Math.atan2(-X!, Z!);
  const sineLatitude = Y!;
  switch (code) {
    case "TAN": return [-X! / (Math.PI * Z!), Y! / (Math.PI * Z!)];
    case "STG": return [-2 * X! / (Math.PI * (1 + Z!)), 2 * Y! / (Math.PI * (1 + Z!))];
    case "MER": return [longitude / Math.PI, Math.atanh(sineLatitude) / Math.PI];
    case "SIN": return [-X!, Y!];
    case "ZEA": {
      const scale = 1 / Math.sqrt(2 * (1 + Z!));
      return [-X! * scale, Y! * scale];
    }
    case "AIT": {
      const cosineLatitude = Math.hypot(X!, Z!);
      const scale = 1 / Math.sqrt(1 + cosineLatitude * Math.cos(longitude / 2));
      return [scale * cosineLatitude * Math.sin(longitude / 2), scale * sineLatitude];
    }
    case "MOL": {
      let lower = -Math.PI / 2, upper = Math.PI / 2;
      for (let i = 0; i < 53; i++) {
        const middle = (lower + upper) / 2;
        if (2 * middle + Math.sin(2 * middle) < Math.PI * sineLatitude) lower = middle;
        else upper = middle;
      }
      const theta = (lower + upper) / 2;
      return [longitude * Math.cos(theta) / Math.PI, Math.sin(theta)];
    }
  }
}

test("all analytic inverses return unit rays and round-trip their forward projection", () => {
  for (const code of PROJECTIONS) {
    for (const x of [-0.95, -0.5, 0, 0.4, 0.9]) {
      for (const y of [-0.99999, -0.8, 0, 0.63, 0.99999]) {
        const ray = analyticRay(code, x, y);
        if (!ray) continue;
        expect(Math.hypot(...ray)).toBeCloseTo(1, 12);
        const [u, v] = forward(code, ray);
        expect(u).toBeCloseTo(x, 8);
        expect(v).toBeCloseTo(y, 8);
      }
    }
  }
});

test("domain limits, pole conventions, display aspect and seam", () => {
  for (const code of ["AIT", "MOL"] as const) {
    expect(projectionAspectRatio(code)).toBe(2);
    expect(analyticRay(code, 0.9, 0.9)).toBeNull();
    expect(analyticRay(code, 0, 1)?.[1]).toBe(1);
    expect(analyticRay(code, 0, -1)?.[1]).toBe(-1);
  }
  expect(analyticRay("SIN", 0.75, 0.75)).toBeNull();
  expect(analyticRay("SIN", 1, 0)?.[2]).toBe(0);
  expect(analyticRay("ZEA", 1, 0)?.[2]).toBe(-1);
  expect(analyticRay("TAN", 1, 1)).not.toBeNull();
  expect(analyticRay("STG", 1, 1)).not.toBeNull();
  const west = analyticRay("MER", -1, 0.9)!;
  const east = analyticRay("MER", 1, 0.9)!;
  expect(west[0]).toBeCloseTo(east[0], 14);
  expect(west[1]).toBeCloseTo(east[1], 14);
  expect(west[2]).toBeCloseTo(east[2], 14);
});

test("mesh error, signed reversals and transparent no-data eligibility", () => {
  const clip = [[0, 0], [1, 0], [0, 1]] as const;
  const ideal = Float32Array.from(clip.flatMap(([x, y]) => [x, y, ...analyticRay("SIN", x, y)!]));
  const flipped = ideal.slice();
  for (let d = 2; d < 5; d++) {
    flipped[5 + d] = ideal[10 + d]!;
    flipped[10 + d] = ideal[5 + d]!;
  }
  const mesh = new MeshPair("SIN", flipped, ideal, Uint16Array.of(0, 1, 2));
  expect(mesh.lookup(-0.2, 0.2)).toBeNull();
  expect(mesh.lookup(0.9, 0.9)).toBeNull();
  expect(mesh.lookup(0.8, 0.2)?.beforeRatio).toBeLessThan(0);
  expect(mesh.lookup(0.8, 0.2)?.afterRatio).toBeGreaterThan(0);
  expect(mesh.lookup(0, 0)?.after).toBe(0);
  const raster = mesh.rasterize(FULL_DOMAIN, 40, 40);
  expect(raster.stats.covered).toBeGreaterThan(0);
  expect(raster.stats.covered).toBeLessThan(raster.stats.total);
  expect(raster.stats.beforeReversals).toBe(1);
  expect(raster.stats.afterReversals).toBe(0);
});

test("published captures agree with each inverse away from projection boundaries", async () => {
  for (const code of PROJECTIONS) {
    const mesh = await readCapture(code);
    const points = [[-0.7, 0.2], [-0.35, -0.4], [0.1, 0.88], [0.75, -0.61]] as const;
    for (const [x, y] of points) {
      const sample = mesh.lookup(x, y);
      expect(sample).not.toBeNull();
      // Interpolated triangle interiors have genuine nonzero angular error.
      expect(sample!.before).toBeLessThan(0.7);
      expect(sample!.after).toBeLessThan(0.7);
    }

    for (const tag of ["before", "after"] as const) {
      const agreement = await interiorVertexAgreement(code, tag);
      expect(agreement.checked).toBeGreaterThan(5000);
      expect(agreement.maxDegrees).toBeLessThan(3e-6);
    }
    expect(mesh.stats.changedTriangles! > 0).toBe(code === "AIT");
    expect(mesh.stats.newReversals).toBe(0);
    if (code === "AIT") {
      expect(mesh.stats.beforeReversals).toBe(109);
      expect(mesh.stats.afterReversals).toBe(0);
      const {before, after} = mesh.rasterize(FULL_DOMAIN, 240, 120).stats;
      expect(after.rms).toBeLessThan(before.rms);
    }
  }
});

test("unwrapped clip rim starts north and proceeds clockwise then inwards", async () => {
  const mesh = await readCapture("AIT");
  const {raster, clipAt} = rasterizeRim(mesh, {width: 36, height: 10, minRadius: 0.92});
  expect(supportsRim("AIT")).toBe(true);
  expect(supportsRim("MER")).toBe(false);
  expect(clipAt(0, 0)).toEqual([0, 1]);
  expect(clipAt(1, 0)).toEqual([0, 1]);
  expect(clipAt(0.25, 0)[0]).toBeCloseTo(1, 12);
  expect(clipAt(0.5, 0)[1]).toBeCloseTo(-1, 12);
  expect(clipAt(0.75, 0)[0]).toBeCloseTo(-1, 12);
  expect(Math.hypot(...clipAt(0.125, 1))).toBeCloseTo(0.92, 12);
  expect(raster.stats.covered).toBeGreaterThan(300);
  expect(raster.stats.total).toBe(360);
});
