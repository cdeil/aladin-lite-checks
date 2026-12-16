// Optional follow-up to the direction scan. Write a flat, one-based triangle
// ID to alpha so triples spanning several primitives can be counted separately.
export async function inspectOrientation(code, { shaders, analyticRay, program, configure, target, geometry }) {
  if (!["MOL", "ZEA"].includes(code)) throw Error("Use MOL or ZEA for the orientation check");
  const width = 3200;
  const height = code === "ZEA" ? 3200 : 1600;
  const vertex = shaders["raytracer.vert"].replace(
    "void main() {",
    "flat out float tid; void main() { tid = 1.0 + float(gl_VertexID / 3);",
  );
  const rgba = shaders["rgba.frag"];
  const fragment = rgba.slice(0, rgba.lastIndexOf("void main()")) +
    "flat in float tid; void main(){out_frag_color=vec4(normalize(frag_pos),tid);}";
  const shader = program(vertex, fragment);
  const load = async kind => {
    const response = await fetch("/" + code + "/after/" + kind);
    if (!response.ok) throw Error("Missing geometry");
    return response.arrayBuffer();
  };
  const vertices = new Float32Array(await load("vertex"));
  const indices = new Uint16Array(await load("index"));
  // Keep the draw order but give each triangle three unshared vertices.
  if (indices.length >= 65536) throw Error("Expanded mesh needs wider indices");
  const v = new Float32Array(indices.length * 5);
  indices.forEach((id, i) => v.set(vertices.subarray(5 * id, 5 * id + 5), 5 * i));
  const mesh = geometry(v, Uint16Array.from(indices, (_, i) => i));
  const output = target(width, height);
  configure(shader, code);
  mesh.draw();
  const rays = new Float32Array(width * height * 4);
  output.read(rays);
  output.dispose();
  mesh.dispose();

  function determinant(values, a, b, c) {
    const x = values[a], y = values[a + 1], z = values[a + 2];
    const u = values[b] - x, w = values[b + 1] - y, t = values[b + 2] - z;
    const i = values[c] - x, j = values[c + 1] - y, k = values[c + 2] - z;
    return x * (w * k - t * j) + y * (t * i - u * k) + z * (u * j - w * i);
  }
  const cross = n => (v[n + 5] - v[n]) * (v[n + 11] - v[n + 1]) -
    (v[n + 10] - v[n]) * (v[n + 6] - v[n + 1]);
  const x = col => (2 * col + 1) / width - 1;
  const y = row => (2 * row + 1) / height - 1;
  function interpolate(n, col, row) {
    const dx = x(col) - v[n], dy = y(row) - v[n + 1];
    const a = (dx * (v[n + 11] - v[n + 1]) - dy * (v[n + 10] - v[n])) / cross(n);
    const b = (dy * (v[n + 5] - v[n]) - dx * (v[n + 6] - v[n + 1])) / cross(n);
    const c = 1 - a - b;
    const direction = [2, 3, 4].map(i => c * v[n + i] + a * v[n + i + 5] + b * v[n + i + 10]);
    const length = Math.hypot(...direction);
    return { weight: Math.min(a, b, c), ray: direction.map(d => d / length) };
  }
  const counts = { code, indexed: indices.length / 3, skipped: 0, reversed: 0,
    opposite: 0, overTwo: 0, overThree: 0, within: [] };
  for (let n = 0; n < v.length; n += 15) {
    const area = cross(n);
    if (Math.abs(area) <= 1e-10) counts.skipped++;
    else if (-determinant(v, n + 2, n + 7, n + 12) / (4 * area) < -1e-9) counts.reversed++;
  }
  for (let row = 0; row + 1 < height; row++) {
    for (let col = 0; col + 1 < width; col++) {
      const centre = 4 * (row * width + col), right = centre + 4, up = centre + width * 4;
      if (!rays[centre + 3] || !rays[right + 3] || !rays[up + 3]) continue;
      const rendered = determinant(rays, centre, right, up);
      if (rendered <= 1e-10) continue;
      const pixels = [[col, row], [col + 1, row], [col, row + 1]];
      const reference = pixels.map(([i, j]) => analyticRay(code, x(i), y(j)));
      if (reference.some(ray => !ray)) continue;
      const expected = determinant(reference.flat(), 0, 3, 6);
      if (expected >= -1e-10) continue;
      counts.opposite++;
      const ids = new Set([centre, right, up].map(p => rays[p + 3] - 1));
      if (ids.size === 3) counts.overThree++;
      else if (ids.size === 2) counts.overTwo++;
      else {
        const id = rays[centre + 3] - 1;
        const samples = pixels.map(([i, j]) => interpolate(id * 15, i, j));
        counts.within.push({ col, row, id, rendered, expected,
          minWeight: Math.min(...samples.map(s => s.weight)),
          interpolated: determinant(samples.flatMap(s => s.ray), 0, 3, 6) });
      }
    }
  }
  return counts;
}
