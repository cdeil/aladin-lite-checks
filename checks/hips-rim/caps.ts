import {analyticRay, projectionAspectRatio} from "./engine.ts";
import type {MeshPair} from "./engine.ts";
import {readCapture} from "./measure.ts";

const CAP_LATITUDE = 85;
const MIN_ABS_Y = Math.sin(CAP_LATITUDE * Math.PI / 180);

function accumulator() {
  return {domainCenters: 0, covered: 0, worse: 0, beforeSquares: 0, afterSquares: 0};
}

function summarize({domainCenters, covered, worse, beforeSquares, afterSquares}: ReturnType<typeof accumulator>) {
  return {
    domainCenters, covered, worse,
    beforeRms: covered ? Math.sqrt(beforeSquares / covered) : null,
    afterRms: covered ? Math.sqrt(afterSquares / covered) : null,
  };
}

export function measureAitCaps(mesh: MeshPair, width = 640) {
  if (mesh.code !== "AIT") throw new Error("Polar-cap sampling requires an AIT mesh");
  if (!Number.isInteger(width) || width < 2 || width > 4096) {
    throw new Error("Width must be an integer from 2 to 4096");
  }

  const height = Math.round(width / projectionAspectRatio(mesh.code));
  const north = accumulator();
  const south = accumulator();
  for (let row = 0; row < height; row++) {
    const y = 1 - 2 * (row + 0.5) / height;
    for (let col = 0; col < width; col++) {
      const x = 2 * (col + 0.5) / width - 1;
      const ideal = analyticRay(mesh.code, x, y);
      if (!ideal || Math.abs(ideal[1]) < MIN_ABS_Y) continue;
      const cap = ideal[1] > 0 ? north : south;
      cap.domainCenters++;
      const sample = mesh.lookup(x, y);
      if (!sample) continue;
      cap.covered++;
      if (sample.after > sample.before) cap.worse++;
      cap.beforeSquares += sample.before ** 2;
      cap.afterSquares += sample.after ** 2;
    }
  }

  return {width, height, capLatitudeDegrees: CAP_LATITUDE, north: summarize(north), south: summarize(south)};
}

if (import.meta.main) {
  const {width, height, capLatitudeDegrees, north, south} = measureAitCaps(
    await readCapture("AIT"), Number(process.argv[2] ?? "640"),
  );
  console.log(`AIT ${width} × ${height} pixel centers, |ideal latitude| ≥ ${capLatitudeDegrees}°`);
  console.table({north, south});
}
