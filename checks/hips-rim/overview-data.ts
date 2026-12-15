import {FULL_DOMAIN, PROJECTIONS, projectionAspectRatio} from "./engine.ts";
import {readCapture} from "./measure.ts";

export async function overviewMeasurements() {
  const width = 640;
  return Promise.all(PROJECTIONS.map(async code => {
    const mesh = await readCapture(code);
    const stats = mesh.rasterize(FULL_DOMAIN, width, width / projectionAspectRatio(code)).stats;
    const metric = (rms: number, peak: number, reversals: number) => ({
      rms: Number(rms.toFixed(5)), peak: Number(peak.toFixed(5)), reversals,
    });
    return {code, before: metric(stats.before.rms, stats.before.max, mesh.stats.beforeReversals),
      after: metric(stats.after.rms, stats.after.max, mesh.stats.afterReversals)};
  }));
}

if (import.meta.main) {
  const results = await overviewMeasurements();
  console.log(`[\n${results.map(row => `  ${JSON.stringify(row)}`).join(",\n")}\n]`);
}
