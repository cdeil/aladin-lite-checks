import {MeshPair, PROJECTIONS, type ProjectionCode} from '../hips-rim/engine.ts';
import {type CaptureCase} from '../hips-rim/captures.ts';

type Version = 'before' | 'rim' | 'after';
type Geometry = {
  vertices: number; triangles: number; vertexBytes: number; indexBytes: number;
  vertexPath: string; indexPath: string;
};
type Time = {
  medianMs: number; q1Ms: number; q3Ms: number;
  drawMedianMs: number; drawQ1Ms: number; drawQ3Ms: number;
};

export type Recording = {
  revisions: Record<Version, string>;
  browser: {engine: string; version: string; cssViewport: [number, number]; devicePixelRatio: number};
  mesh: Record<ProjectionCode, Record<Version, Geometry>>;
  timing: Record<ProjectionCode, Record<Version, Time> & {from: ProjectionCode}>;
  protocol: {cpu: string; clockTickMs: number; batches: number; switchesPerBatch: number; warmupBatches: number; drawBatches: number; drawsPerBatch: number};
  cases: (CaptureCase & {
    rim: string;
    pixelMetrics: {rim: CaptureCase['pixelMetrics']['after']};
  })[];
};

export function validateRecording(data: Recording): Recording {
  for (const version of ['before', 'rim', 'after'] as const) {
    if (!/^[\da-f]{40}$/.test(data.revisions[version])) throw Error('Invalid revision');
    for (const code of PROJECTIONS) {
      const row = data.mesh[code][version];
      if (row.vertexBytes !== row.vertices * 20 || row.indexBytes !== row.triangles * 6) {
        throw Error(`Invalid ${code} buffer size`);
      }
      const time = data.timing[code][version];
      for (const [q1, median, q3] of [[time.q1Ms, time.medianMs, time.q3Ms],
        [time.drawQ1Ms, time.drawMedianMs, time.drawQ3Ms]]) {
        if (!(0 <= q1 && q1 <= median && median <= q3 && Number.isFinite(q3))) {
          throw Error(`Invalid ${code} timing`);
        }
      }
    }
  }
  return data;
}

export async function fetchRecording(folder: URL): Promise<Recording> {
  const response = await fetch(new URL('manifest.json', folder));
  if (!response.ok) throw Error(`Capture manifest returned HTTP ${response.status}`);
  return validateRecording(await response.json());
}

type Reader = (input: string) => Promise<ArrayBuffer>;
export async function readPair(rows: Recording['mesh'], code: ProjectionCode, read: Reader): Promise<MeshPair> {
  const {before, after} = rows[code];
  // Identical control meshes share the same URLs.
  const reads = new Map<string,Promise<ArrayBuffer>>();
  const buffer = async (path: string, bytes: number) => {
    if (!reads.has(path)) reads.set(path, read(path));
    const data = await reads.get(path)!;
    if (data.byteLength !== bytes) throw Error(`Unexpected ${code} buffer size`);
    return data;
  };
  return MeshPair.fromBuffers(code, ...await Promise.all([
    buffer(before.vertexPath, before.vertexBytes), buffer(after.vertexPath, after.vertexBytes),
    buffer(before.indexPath, before.indexBytes), buffer(after.indexPath, after.indexBytes),
  ]));
}
