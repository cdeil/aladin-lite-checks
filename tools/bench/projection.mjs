// Hammer inverse in double precision, independently recovering longitude and latitude.
export function hammer(x, y) {
  const scale = Math.sqrt(1 - (x * x + y * y) / 2);
  const lon = 2 * Math.atan2(-Math.SQRT2 * x * scale, 2 * scale * scale - 1);
  const lat = Math.asin(Math.SQRT2 * y * scale);
  const c = Math.cos(lat);
  return [Math.sin(lon) * c, Math.sin(lat), Math.cos(lon) * c];
}

// Independent HPX reference: project onto the interrupted plane and locate the
// diamond which contains this direction. The shader takes a direct index path.
export function faceAt(x, y, z) {
  const turn = (Math.atan2(x, z) * 2) / Math.PI;
  const polar = Math.abs(y) > 2 / 3;
  const s = polar ? Math.sqrt(Math.max(0, 3 * (1 - Math.abs(y)))) : 1;
  const k = Math.floor(turn) + 0.5;
  const X = k + (turn - k) * s;
  const Y = polar ? Math.sign(y) * (1 - s / 2) : 0.75 * y;
  for (let face = 0; face < 12; face++) {
    const row = (face >> 2) - 1;
    const dx = X - ((face & 3) + 0.5 * Math.abs(row));
    const u = dx - 4 * Math.round(dx / 4);
    const v = Y + 0.5 * row;
    if (Math.abs(u) + Math.abs(v) <= 0.50000000000001) return [face, 0.5 + v - u, 0.5 + v + u];
  }
  throw Error('Direction outside HPX grid');
}
