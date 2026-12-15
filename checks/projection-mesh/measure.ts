import {chordGap} from './chords.ts';
import {poleSweep} from './poles.ts';
import {PROJECTIONS, analyticRay, projectionAspectRatio, supportsRim, type MeshPair} from '../hips-rim/engine.ts';
import {readPair, validateRecording} from './recording.ts';

const CAP_HEIGHT = Math.sin(85 * Math.PI / 180);

function area() {
  let domain = 0, common = 0, gained = 0, lost = 0, worse = 0, improved = 0;
  let beforeSquares = 0, afterSquares = 0, beforePeak = 0, afterPeak = 0;

  return {
    add({before, after}: NonNullable<ReturnType<MeshPair['sample']>>) {
      domain++;
      if (!before || !after) {
        if (before) lost++;
        if (after) gained++;
        return;
      }
      common++;
      if (after.error > before.error) worse++;
      if (after.error < before.error) improved++;
      beforeSquares += before.error ** 2;
      afterSquares += after.error ** 2;
      beforePeak = Math.max(beforePeak, before.error);
      afterPeak = Math.max(afterPeak, after.error);
    },
    finish() {
      if (!common) throw Error('No common samples');
      const metric = (sum: number, peak: number) => ({
        rms: Number(Math.sqrt(sum / common).toFixed(7)), peak: Number(peak.toFixed(7)),
      });
      return {domain, common, gained, lost, worse, improved,
        before: metric(beforeSquares, beforePeak), after: metric(afterSquares, afterPeak)};
    },
  };
}

/** Streaming measurement for dense grids, without allocating per-pixel arrays. */
export function measure(mesh: MeshPair, width: number) {
  const height = Math.round(width / projectionAspectRatio(mesh.code));
  const hasCaps = mesh.code === 'AIT' || mesh.code === 'MOL';
  const all = area(), north = area(), south = area(), center = area(), rim = area();
  const disc = supportsRim(mesh.code);
  for (let row = 0; row < height; row++) {
    const y = 1 - 2 * (row + 0.5) / height;
    for (let col = 0; col < width; col++) {
      const x = 2 * (col + 0.5) / width - 1;
      const sample = mesh.sample(x, y);
      if (!sample) continue;
      all.add(sample);
      if (disc) {
        const r2 = x * x + y * y;
        if (r2 < 0.5 ** 2) center.add(sample);
        if (r2 >= 0.94 ** 2) rim.add(sample);
      }
      if (hasCaps && Math.abs(analyticRay(mesh.code, x, y)![1]) >= CAP_HEIGHT) {
        (y >= 0 ? north : south).add(sample);
      }
    }
  }
  return {code: mesh.code, width, height, ...all.finish(),
    beforeReversals: mesh.stats.beforeReversals, afterReversals: mesh.stats.afterReversals,
    bands: disc ? {center: center.finish(), rim: rim.finish()} : null,
    sweep: poleSweep(mesh), caps: hasCaps ? {north: north.finish(), south: south.finish()} : null};
}

export type Measurements = (ReturnType<typeof measure> & {
  chords: ReturnType<typeof chordGap> | null;
})[];
const folder = new URL('../../public/checks/projection-mesh/captures/', import.meta.url);

export async function measurements(width: number, captures = folder): Promise<Measurements> {
  if (!Number.isInteger(width) || width < 128 || width > 4096) throw Error('Use a grid width from 128 to 4096');
  const data = validateRecording(await Bun.file(new URL('manifest.json', captures)).json());
  const read = (path: string) => Bun.file(new URL(path, captures)).arrayBuffer();
  const result = [];
  for (const code of PROJECTIONS) {
    const row = measure(await readPair(data.mesh, code, read), width);
    const {vertexPath, indexPath} = data.mesh[code].after;
    const chords = row.sweep ? chordGap(await read(vertexPath), await read(indexPath)) : null;
    result.push({...row, chords});
  }
  return result;
}

if (import.meta.main) {
  const result = await measurements(Number(process.argv[2] ?? 640));
  console.log(JSON.stringify(result, null, 2));
}
