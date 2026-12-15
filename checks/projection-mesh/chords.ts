/** For each outer edge of the shared-vertex mesh, measure the separation
 * between its line and the parallel tangent of the 3200 × 1600 ellipse.
 * This is a geometric shortfall in device pixels, independent of ray error.
 */
export function chordGap(vertexBytes: ArrayBuffer, indexBytes: ArrayBuffer) {
  const vertices = new DataView(vertexBytes);
  const indices = new DataView(indexBytes);
  const boundary = new Map<number,[number,number]>();
  const position = (index: number) => [
    1600 * vertices.getFloat32(index * 20, true),
    800 * vertices.getFloat32(index * 20 + 4, true),
  ];
  for (let i = 0; i < indices.byteLength; i += 6) {
    for (let j = 0; j < 3; j++) {
      const a = indices.getUint16(i + 2 * j, true);
      const b = indices.getUint16(i + 2 * ((j + 1) % 3), true);
      // The shared sides of neighboring triangles cancel in pairs.
      const key = 65536 * Math.min(a,b) + Math.max(a,b);
      if (!boundary.delete(key)) boundary.set(key, [a,b]);
    }
  }

  let max = 0;
  for (const [a,b] of boundary.values()) {
    const [x,y] = position(a), [u,v] = position(b);
    const length = Math.hypot(u-x, v-y);
    const nx = (v-y) / length, ny = (x-u) / length;
    const support = Math.hypot(1600 * nx, 800 * ny);
    max = Math.max(max, support - Math.abs(nx*x + ny*y));
  }
  return {edges: boundary.size, maxDevicePx: Number(max.toFixed(7))};
}
