// Plot the synthetic textures through the CPU Hammer inverse. The diagram
// shows the ideal inputs and equal-weight result, not a measured frame.
import {PNG} from 'pngjs';
import {pixels, TILE} from './scene.mjs';
import {faceAt, hammer} from './projection.mjs';

const inputs = [0, 1, 2, 3].map((k) => pixels(k, true));
const sky = new PNG({width: 840, height: 240});
function plot(x0, y0, width, maps) {
  for (let y = 0; y < width / 2; y++) {
    for (let x = 0; x < width; x++) {
      const u = (2 * (x + 0.5)) / width - 1;
      const v = 1 - (4 * (y + 0.5)) / width;
      if (u * u + v * v > 1) continue;
      const [face, s, t] = faceAt(...hammer(u, v));
      const pixel = (a) => Math.min(TILE - 1, Math.max(0, Math.floor(a * TILE)));
      const src = 4 * ((face * TILE + pixel(t)) * TILE + pixel(s));
      const dest = 4 * ((y0 + y) * sky.width + x0 + x);
      for (let i = 0; i < 3; i++)
        sky.data[dest + i] = Math.round(maps.reduce((sum, m) => sum + m[src + i], 0) / maps.length);
      sky.data[dest + 3] = 255;
    }
  }
}
inputs.forEach((map, i) => plot((i % 2) * 196, Math.floor(i / 2) * 132 + 9, 180, [map]));
plot(480, 30, 360, inputs);
process.stdout.write(PNG.sync.write(sky));
