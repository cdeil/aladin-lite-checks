import type {MeshPair} from '../hips-rim/engine.ts';

type PolarCode = 'AIT' | 'MOL';

/** Longitude and latitude in degrees in the unrotated mesh frame. */
export function project(code: PolarCode, longitude: number, latitude: number) {
  const lambda = longitude * Math.PI / 180;
  const phi = latitude * Math.PI / 180;
  if (code === 'AIT') {
    const scale = Math.sqrt(1 + Math.cos(phi) * Math.cos(lambda / 2));
    return [Math.cos(phi) * Math.sin(lambda / 2) / scale, Math.sin(phi) / scale] as const;
  }
  // 2θ + sin(2θ) is strictly increasing on (-π/2, π/2). Bisection
  // stays bounded even where the derivative approaches zero at the poles.
  let lo = -Math.PI / 2, hi = Math.PI / 2;
  const target = Math.PI * Math.sin(phi);
  for (let n = 0; n < 54; n++) {
    const theta = (lo + hi) / 2;
    if (2 * theta + Math.sin(2 * theta) < target) lo = theta;
    else hi = theta;
  }
  const theta = (lo + hi) / 2;
  return [longitude / 180 * Math.cos(theta), Math.sin(theta)] as const;
}

export function poleSweep(mesh: MeshPair) {
  const {code} = mesh;
  if (code !== 'AIT' && code !== 'MOL') return null;
  return [85, 88, 89, 89.5, 89.9, 89.99].map(latitude => {
    function arc(phi: number, code: PolarCode) {
      let common = 0, before = 0, after = 0;
      let firstSquares = 0, lastSquares = 0;
      for (let lon = -179; lon <= 179; lon += 2) {
        const [x,y] = project(code, lon, phi);
        const sample = mesh.sample(x,y);
        if (!sample) throw Error('A polar sample fell outside the analytic domain');
        if (sample.before) before++;
        if (sample.after) after++;
        if (!sample.before || !sample.after) continue;
        common++;
        firstSquares += sample.before.error ** 2;
        lastSquares += sample.after.error ** 2;
      }
      const rms = (squares: number) => common ? Number(Math.sqrt(squares / common).toFixed(7)) : null;
      return {before, after, common, beforeRms: rms(firstSquares), afterRms: rms(lastSquares)};
    }
    return {latitude, north: arc(latitude,code), south: arc(-latitude,code)};
  });
}
