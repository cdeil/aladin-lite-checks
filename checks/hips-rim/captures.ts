import type {ProjectionCode} from './engine.ts';
export type CaptureCase = {
  id: string;
  title: string;
  description: string;
  projection: ProjectionCode;
  x: number;
  y: number;
  longitude: number;
  latitude: number;
  sigmaDegrees: number;
  before: string;
  after: string;
  center: [number, number];
  width: number;
  height: number;
  pixelMetrics: {
    before: {centroidErrorDevicePx: number | null};
    after: {centroidErrorDevicePx: number | null};
    pixelsIdentical: boolean;
  };
};

export const DEFAULT_CASE = 'rim-north-east';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isMetrics(value: unknown): value is CaptureCase['pixelMetrics']['before'] {
  return isRecord(value) && (value.centroidErrorDevicePx === null ||
    (typeof value.centroidErrorDevicePx === 'number' && Number.isFinite(value.centroidErrorDevicePx)));
}

function isCapture(value: unknown): value is CaptureCase {
  if (!isRecord(value) || !isRecord(value.pixelMetrics) || value.projection !== 'AIT') return false;
  const { id, title, description, x, y, longitude, latitude, sigmaDegrees, before, after, center, width, height, pixelMetrics } = value;
  return typeof id === 'string' && /^[a-z0-9-]+$/.test(id) &&
    typeof title === 'string' && typeof description === 'string' &&
    typeof x === 'number' && Math.abs(x) <= 1 &&
    typeof y === 'number' && Math.abs(y) <= 1 &&
    typeof longitude === 'number' && Number.isFinite(longitude) &&
    typeof latitude === 'number' && Math.abs(latitude) <= 90 &&
    typeof sigmaDegrees === 'number' && Number.isFinite(sigmaDegrees) && sigmaDegrees > 0 &&
    before === `spots/${id}/before.png` && after === `spots/${id}/after.png` &&
    Array.isArray(center) && center.length === 2 && center.every(coordinate => typeof coordinate === 'number' && Number.isFinite(coordinate)) &&
    typeof width === 'number' && Number.isInteger(width) && width > 0 &&
    typeof height === 'number' && Number.isInteger(height) && height > 0 &&
    typeof pixelMetrics.pixelsIdentical === 'boolean' &&
    isMetrics(pixelMetrics.before) && isMetrics(pixelMetrics.after);
}

export async function fetchCases(folder: URL): Promise<CaptureCase[]> {
  const response = await fetch(new URL('manifest.json', folder));
  if (!response.ok) throw new Error(`Capture manifest returned HTTP ${response.status}`);
  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.cases)) throw new Error('Invalid capture manifest');
  const cases = data.cases.filter(isCapture);
  if (!cases.length) throw new Error('No matched captures in the manifest');
  return cases;
}
