// Fixed scene and output dimensions in device pixels. No display canvas or animation loop.
export const TILE = 512;
export let FRAMES = 6;
export function useLongBatch() {
  FRAMES = 24;
}
export const MAX_LAYERS = 4;
export const FLOATS = 20;
export const MODES = ["base", "shared", "analytic"];

export function checkQuality(info, layout) {
  const { job, filter, pairs, runs } = info;
  check(job === "quality" && info.layout === layout, "Wrong quality condition");
  check(["nearest", "linear"].includes(filter), "Missing filter");
  check(pairs === 1 && runs.length === 2, "Incomplete quality sessions");
  const [a, b] = runs;
  check(
    [a.api, b.api].sort().join() === "gl,gpu" &&
      a.seed === b.seed &&
      a.browser === b.browser &&
      a.filter === filter &&
      b.filter === filter,
    "Unpaired quality sessions",
  );
}

export async function geometry(which) {
  if (which === "analytic") {
    // One screen triangle, identical vertex stride for the two APIs.
    return {
      v: new Float32Array([-1, -1, 0, 0, 0, 3, -1, 0, 0, 0, -1, 3, 0, 0, 0]),
      i: new Uint16Array([0, 1, 2]),
    };
  }
  async function load(ext) {
    const response = await fetch("./geometry/" + which + "." + ext);
    if (!response.ok) throw Error("Missing " + which + "." + ext);
    return response.arrayBuffer();
  }
  return { v: new Float32Array(await load("f32")), i: new Uint16Array(await load("u16")) };
}

// Twelve distinct 512x512 RGBA8 faces per layer. For the first layer
// R encodes the face, G and B encode column and row. Nearest or linear filtering.
// Overlays have distinct orientations and colours, always opaque texels.
export function pixels(layer, aligned = false) {
  const block = new Uint8Array(12 * TILE * TILE * 4);
  let i = 0;
  for (let face = 0; face < 12; face++)
    for (let row = 0; row < TILE; row++)
      for (let col = 0; col < TILE; col++) {
        const g = col >> 1,
          b = row >> 1;
        block[i++] = 12 + 20 * ((face + layer * 5) % 12);
        block[i++] = aligned ? ((4 - layer) * g) >> 2 : layer & 1 ? 255 - g : g;
        block[i++] = aligned ? ((layer + 1) * b) >> 2 : layer & 2 ? 255 - b : b;
        block[i++] = 255;
      }
  return block;
}

export function cameras(stride, layers, angle, step = 0.011, aligned = false) {
  const out = new Float32Array((FRAMES * layers * stride) / 4);
  for (let f = 0; f < FRAMES; f++)
    for (let k = 0; k < layers; k++) {
      const index = aligned ? 0 : k;
      const yaw = angle + f * step + index * 0.71;
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      const a = 0.22 * index;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      // Column-major camera transform, Y rotation after X rotation.
      out.set(
        [
          c,
          0,
          -s,
          0,
          s * sa,
          ca,
          c * sa,
          0,
          s * ca,
          -sa,
          c * ca,
          0,
          0,
          0,
          0,
          1,
          1 / (k + 1),
          0,
          0,
          0,
        ],
        ((f * layers + k) * stride) / 4,
      );
    }
  return out;
}

export function check(value, why) {
  if (!value) throw Error(why);
  return value;
}

export function yieldBrowser() {
  const { port1, port2 } = new MessageChannel();
  return new Promise((resolve) => {
    port1.onmessage = () => {
      port1.close();
      port2.close();
      resolve();
    };
    port2.postMessage(null);
  });
}
