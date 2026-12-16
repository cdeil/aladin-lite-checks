import fs from "node:fs/promises";
import { join, dirname } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { inBrowser } from "./browser.mjs";
const { R, I } = process.env;
const [engine = "chromium", test = "grid", which = "ALL"] = process.argv.slice(2);
const projection = ["TAN", "STG", "SIN", "ZEA", "AIT", "MOL", "MER"];
const keys = which === "ALL" ? projection : which.split(",");
const manifestRoot = join(R, "public/checks/projection-mesh/captures");
const { mesh } = JSON.parse(await fs.readFile(join(manifestRoot, "manifest.json"), "utf8"));
const ref = stripTypeScriptTypes(
  (await fs.readFile(join(R, "checks/hips-rim/engine.ts"), "utf8")).split("type Triangle =")[0],
);
const allowed = { "/reference.mjs": { body: ref, mime: "text/javascript" } };
for (const code of keys)
  for (const mode of ["before", "after"])
    for (const kind of ["vertex", "index"]) {
      const path = mesh[code][mode][kind + "Path"];
      if (!/^(?:\.\.\/\.\.\/hips-rim\/captures\/)?[A-Z]+\/[a-z]+\.(?:u16|f32)$/.test(path))
        throw Error("Unknown fixture path " + path);
      allowed["/" + code + "/" + mode + "/" + kind] = {
        file: join(manifestRoot, path),
        mime: "application/octet-stream",
      };
    }
allowed["/orientation.mjs"] = {
  file: join(import.meta.dirname, "orientation.mjs"),
  mime: "text/javascript",
};
allowed["/poles.mjs"] = {
  body: stripTypeScriptTypes(await fs.readFile(join(R, "checks/projection-mesh/poles.ts"), "utf8")),
  mime: "text/javascript",
};
async function expand(file) {
  const lines = (await fs.readFile(file, "utf8")).split("\n");
  return (
    await Promise.all(
      lines.map((l) =>
        l.startsWith("#include ")
          ? expand(join(dirname(file), l.slice(9).split(";")[0]))
          : l.trim().startsWith("//")
            ? ""
            : l,
      ),
    )
  ).join("\n");
}
const sources = {};
for (const variant of ["tree", "baseline"]) {
  const read = (f) => expand(join(I, variant, "src/glsl/webgl2/hips/raytracer", f));
  const shaders = {};
  for (const name of [
    "raytracer.vert",
    "backcolor.vert",
    "backcolor.frag",
    "rgba.frag",
    "rgba2cmap.frag",
    "u8.frag",
    "i16.frag",
    "i32.frag",
    "f32.frag",
  ]) {
    shaders[name] = await read(name);
  }
  sources[variant] = shaders;
}
const results = await inBrowser(
  engine,
  async (page, { version }) => {
    const data = await page.evaluate(
      async ({ test, keys, projection, sources }) => {
        const { analyticRay } = await import("/reference.mjs");
        const gl = document
          .createElement("canvas")
          .getContext("webgl2", { antialias: false, alpha: true, depth: false, stencil: false });
        if (!gl?.getExtension("EXT_color_buffer_float")) throw Error("RGBA32F unavailable");
        gl.disable(gl.DITHER);
        const debug = gl.getExtension("WEBGL_debug_renderer_info");
        const name = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        if (/swiftshader|llvmpipe|software/i.test(name)) throw Error("No hardware GPU");
        const result = { renderer: name, test, data: [] };
        function program(vs, fs) {
          const p = gl.createProgram();
          function attach(type, code) {
            const s = gl.createShader(type);
            gl.shaderSource(s, code);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
            gl.attachShader(p, s);
            gl.deleteShader(s);
          }
          attach(gl.VERTEX_SHADER, vs);
          attach(gl.FRAGMENT_SHADER, fs);
          gl.linkProgram(p);
          if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
          return p;
        }
        function geometry(v, i) {
          const vao = gl.createVertexArray();
          gl.bindVertexArray(vao);
          const vertices = gl.createBuffer();
          const indices = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
          gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW);
          gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
          gl.enableVertexAttribArray(1);
          return {
            vao,
            count: i.length,
            draw() {
              gl.bindVertexArray(vao);
              gl.drawElements(gl.TRIANGLES, i.length, gl.UNSIGNED_SHORT, 0);
            },
            dispose() {
              gl.deleteVertexArray(vao);
              gl.deleteBuffer(indices);
              gl.deleteBuffer(vertices);
            },
          };
        }
        async function shape(code, mode) {
          if (mode === "inverse")
            return geometry(
              new Float32Array([-1, -1, 0, 0, 0, 3, -1, 0, 0, 0, -1, 3, 0, 0, 0]),
              new Uint16Array([0, 1, 2]),
            );
          async function load(kind) {
            const r = await fetch("/" + code + "/" + mode + "/" + kind);
            if (!r.ok) throw Error("Missing fixture");
            return r.arrayBuffer();
          }
          return geometry(
            new Float32Array(await load("vertex")),
            new Uint16Array(await load("index")),
          );
        }
        function target(w, h, float = true) {
          const tex = gl.createTexture(),
            fbo = gl.createFramebuffer();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texStorage2D(gl.TEXTURE_2D, 1, float ? gl.RGBA32F : gl.RGBA8, w, h);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
            throw Error("Invalid attachment");
          gl.viewport(0, 0, w, h);
          gl.clearColor(0, 0, 0, 0);
          return {
            read(out) {
              gl.readPixels(0, 0, w, h, gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, out);
              if (gl.isContextLost() || gl.getError() !== 0) throw Error("GL error");
            },
            dispose() {
              gl.deleteFramebuffer(fbo);
              gl.deleteTexture(tex);
            },
          };
        }
        const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
        const c = Math.cos(1.71),
          s = Math.sin(1.71),
          a = Math.cos(0.71),
          b = Math.sin(0.71);
        const rotation = [c, 0, -s, s * b, a, c * b, s * a, -b, c * a];
        function configure(p, code, model = identity, ratio = 1, zoom = 1) {
          gl.useProgram(p);
          const loc = (k) => gl.getUniformLocation(p, k);
          gl.uniform2f(loc("ndc_to_clip"), 1, ratio);
          gl.uniform1f(loc("czf"), zoom);
          gl.uniformMatrix3fv(loc("model"), false, model);
          gl.uniform1i(loc("u_proj"), projection.indexOf(code));
          gl.clear(gl.COLOR_BUFFER_BIT);
          return loc;
        }
        function diagnostic(sh, vertex = sh["raytracer.vert"]) {
          const original = sh["rgba.frag"];
          const call = original.includes("survey_ray()") ? "survey_ray()" : "normalize(frag_pos)";
          const fragment =
            original.slice(0, original.lastIndexOf("void main()")) +
            "void main(){out_frag_color=vec4(" +
            call +
            ",1.0);}";
          return program(vertex, fragment);
        }
        function error(d, pixels, i) {
          const n = Math.hypot(pixels[i], pixels[i + 1], pixels[i + 2]);
          if (!(Math.abs(n - 1) < 0.0002)) throw Error("Non-unit ray " + n);
          const chord = Math.hypot(
            d[0] - pixels[i] / n,
            d[1] - pixels[i + 1] / n,
            d[2] - pixels[i + 2] / n,
          );
          return (360 / Math.PI) * Math.asin(Math.min(1, chord / 2));
        }
        function stats() {
          let n = 0,
            square = 0,
            peak = -1,
            worstAt = null;
          return {
            add(e, x, y) {
              n++;
              square += e * e;
              if (e > peak) {
                peak = e;
                worstAt = [x, y];
              }
            },
            finish() {
              return { n, rms: n ? Math.sqrt(square / n) : null, peak: n ? peak : null, worstAt };
            },
          };
        }
        if (test === "orientation") {
          const { inspectOrientation } = await import("/orientation.mjs");
          for (const code of keys) {
            result.data.push(await inspectOrientation(code, {
              shaders: sources.baseline, analyticRay, program, configure, target, geometry,
            }));
          }
          return result;
        }
        if (test === "grid" || test === "large" || test === "allpixels" || test === "profile") {
          const old = diagnostic(sources.baseline),
            current = diagnostic(sources.tree);
          for (const code of keys) {
            const aspect = code === "AIT" || code === "MOL" ? 2 : 1;
            const variants =
              test === "profile"
                ? [{ w: 640, h: 640 / aspect, model: identity, zoom: 1 }]
                : test === "grid"
                  ? [
                      { w: 640, h: 640 / aspect, model: identity, zoom: 1 },
                      { w: 797, h: 501, model: rotation, zoom: 0.777 },
                    ]
                  : [{ w: 3200, h: 3200 / aspect, model: identity, zoom: 1 }];
            for (const { w, h, model, zoom } of variants) {
              const fb = target(w, h),
                pixels = new Float32Array(4 * w * h);
              const ratio = (aspect * h) / w;
              for (const mode of ["before", "after", "inverse"]) {
                const geo = await shape(code, mode);
                configure(mode === "inverse" ? current : old, code, model, ratio, zoom);
                geo.draw();
                fb.read(pixels);
                const all = stats(),
                  rim = stats(),
                  caps = stats(),
                  center = stats();
                const radii = test === "profile" ? Array.from({ length: 50 }, () => stats()) : null;
                const step = test === "large" ? 5 : 1;
                let missing = 0,
                  extra = 0,
                  valid = 0,
                  fold = 0,
                  finiteDifferenceReversals = 0;
                const exclusions = [];
                for (let row = 0; row < h; row += step)
                  for (let col = 0; col < w; col += step) {
                    const x = ((2 * col + 1) / w - 1) * zoom;
                    const y = ((2 * row + 1) / h - 1) * ratio * zoom;
                    const d = analyticRay(code, x, y);
                    const i = 4 * (row * w + col);
                    if (!d) {
                      if (pixels[i + 3]) {
                        extra++;
                        if (exclusions.length < 5)
                          exclusions.push({ col, row, x, y, r: Math.hypot(x, y) });
                      }
                      continue;
                    }
                    valid++;
                    if (!pixels[i + 3]) {
                      missing++;
                      if (exclusions.length < 5)
                        exclusions.push({ col, row, x, y, r: Math.hypot(x, y) });
                      continue;
                    }
                    const [vx, vy, vz] = d;
                    const transformed = [0, 1, 2].map(
                      (j) => vx * model[j] + vy * model[j + 3] + vz * model[j + 6],
                    );
                    const e = error(transformed, pixels, i);
                    all.add(e, col, h - 1 - row);
                    const r =
                      aspect === 2 || code === "SIN" || code === "ZEA"
                        ? Math.hypot(x, y)
                        : Math.max(Math.abs(x), Math.abs(y));
                    if (radii)
                      radii[Math.min(radii.length - 1, Math.floor(r * radii.length))].add(
                        e,
                        col,
                        h - 1 - row,
                      );
                    if (r >= 0.94) rim.add(e, col, h - 1 - row);
                    if (r < 0.5) center.add(e, col, h - 1 - row);
                    if (Math.abs(vy) > Math.sin((85 * Math.PI) / 180))
                      caps.add(e, col, h - 1 - row);
                    if (col + 1 < w && row + 1 < h && pixels[i + 7] && pixels[i + w * 4 + 3]) {
                      // Outward direction convention. x increases toward the west.
                      const j = i + 4,
                        k = i + 4 * w;
                      const ax = pixels[j] - pixels[i],
                        ay = pixels[j + 1] - pixels[i + 1],
                        az = pixels[j + 2] - pixels[i + 2];
                      const bx = pixels[k] - pixels[i],
                        by = pixels[k + 1] - pixels[i + 1],
                        bz = pixels[k + 2] - pixels[i + 2];
                      const det =
                        (ay * bz - az * by) * pixels[i] +
                        (az * bx - ax * bz) * pixels[i + 1] +
                        (ax * by - ay * bx) * pixels[i + 2];
                      // A finite triangle can reverse even for the exact inverse near a pole.
                      if (det > 1e-10) {
                        finiteDifferenceReversals++;
                        const right = analyticRay(code, x + (2 * zoom) / w, y);
                        const up = analyticRay(code, x, y + (2 * ratio * zoom) / h);
                        if (right && up) {
                          const [rx, ry, rz] = right.map((v, k) => v - d[k]);
                          const [ux, uy, uz] = up.map((v, k) => v - d[k]);
                          const expected =
                            (ry * uz - rz * uy) * d[0] +
                            (rz * ux - rx * uz) * d[1] +
                            (rx * uy - ry * ux) * d[2];
                          if (expected < -1e-10) fold++;
                        }
                      }
                    }
                  }
                geo.dispose();
                result.data.push({
                  code,
                  mode,
                  w,
                  h,
                  zoom,
                  ratio,
                  step,
                  valid,
                  missing,
                  extra,
                  fold,
                  finiteDifferenceReversals,
                  exclusions,
                  radii: radii?.map((bin) => bin.finish()),
                  all: all.finish(),
                  rim: rim.finish(),
                  center: center.finish(),
                  caps: caps.finish(),
                });
              }
              fb.dispose();
            }
          }
        }
        if (test === "points") {
          const { project } = await import("/poles.mjs");
          const vertex =
            "#version 300 es\nprecision highp float;layout(location=0) in vec2 point;uniform float count;out vec2 out_clip_pos;out vec3 frag_pos;void main(){float x=(float(gl_VertexID)+0.5)/count;gl_Position=vec4(2.0*x-1.0,0.,0.,1.);gl_PointSize=1.;out_clip_pos=point;frag_pos=vec3(0.,0.,1.);}";
          const p = diagnostic(sources.tree, vertex);
          for (const code of ["AIT", "MOL", "SIN", "ZEA", "STG"]) {
            const input = [];
            const levels = [85, 88, 89, 89.5, 89.9, 89.99, 89.999, 90];
            for (const sign of [-1, 1])
              for (const latitude of levels) {
                const lat = latitude * sign;
                const phi = (lat * Math.PI) / 180;
                for (let lam = -179; lam <= 179; lam += 2) {
                  if (latitude === 90 && lam !== -179) continue;
                  if (code === "SIN" && latitude !== 90 && Math.abs(lam) > 90) continue;
                  const l = (lam * Math.PI) / 180;
                  const d =
                    latitude === 90
                      ? [0, sign, 0]
                      : [-Math.cos(phi) * Math.sin(l), Math.sin(phi), Math.cos(phi) * Math.cos(l)];
                  let x, y;
                  if (code === "SIN") {
                    x = -d[0];
                    y = d[1];
                  } else if (code === "ZEA") {
                    const s = Math.sqrt(2 * (1 + d[2]));
                    x = -d[0] / s;
                    y = d[1] / s;
                  } else if (code === "STG") {
                    const s = (Math.PI * (1 + d[2])) / 2;
                    x = -d[0] / s;
                    y = d[1] / s;
                  } else if (latitude === 90) {
                    x = 0;
                    y = sign;
                  } else [x, y] = project(code, lam, lat);
                  input.push({ x, y, lam, lat, d });
                }
              }
            const n = input.length,
              fb = target(n, 1),
              out = new Float32Array(4 * n);
            const loc = configure(p, code);
            gl.uniform1f(loc("count"), n);
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
            gl.bufferData(
              gl.ARRAY_BUFFER,
              new Float32Array(input.flatMap((v) => [v.x, v.y])),
              gl.STATIC_DRAW,
            );
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(0);
            gl.drawArrays(gl.POINTS, 0, n);
            fb.read(out);
            fb.dispose();
            const bins = {};
            for (const [j, { x, y, lam, lat, d }] of input.entries()) {
              const row = (bins[lat] ??= {
                code,
                lat,
                n: 0,
                roundedOut: 0,
                missing: 0,
                spurious: 0,
                ray: stats(),
                input: stats(),
                original: stats(),
              });
              row.n++;
              const rounded = analyticRay(code, Math.fround(x), Math.fround(y));
              if (!rounded) row.roundedOut++;
              else row.input.add(error(d, rounded, 0), lam, lat);
              if (!out[4 * j + 3]) {
                row.missing++;
                continue;
              }
              if (!rounded) row.spurious++;
              else row.ray.add(error(rounded, out, j * 4), lam, lat);
              row.original.add(error(d, out, j * 4), lam, lat);
            }
            for (const row of Object.values(bins)) {
              for (const k of ["input", "ray", "original"]) row[k] = row[k].finish();
              result.data.push(row);
            }
          }
        }
        if (test === "channels") {
          // Draw the same red ramp encoded as color and each native-display FITS representation.
          const names = ["rgba", "rgba2cmap", "f32", "i32", "i16", "u8"];
          const src = sources.tree;
          const background = program(src["backcolor.vert"], src["backcolor.frag"]);
          const programs = names.map((name) => program(src["raytracer.vert"], src[name + ".frag"]));
          const tri = await shape("AIT", "inverse");
          const w = 301,
            h = 223;
          const fb = target(w, h, false);
          function texture(type, unit) {
            gl.activeTexture(gl.TEXTURE0 + unit);
            const t = gl.createTexture();
            gl.bindTexture(type, t);
            gl.texParameteri(type, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(type, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(type, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(type, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            return t;
          }
          texture(gl.TEXTURE_2D, 1);
          const cmap = new Uint8Array(4 * 256);
          for (let j = 0; j < 256; j++) cmap.set([j, j, j, 255], j * 4);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, cmap);
          texture(gl.TEXTURE_2D_ARRAY, 0);
          const n = 32;
          for (const code of keys) {
            const buffers = [];
            const ratio = ((code === "AIT" || code === "MOL" ? 2 : 1) * h) / w;
            const loc = configure(background, code, rotation, ratio, 1);
            gl.uniform3f(loc("color"), 0.3, 0.5, 0.75);
            tri.draw();
            const bg = new Uint8Array(4 * w * h);
            fb.read(bg);
            const channels = [];
            for (const [j, name] of names.entries()) {
              const pixel = new Uint8Array(n * n * 12 * 4),
                view = new DataView(pixel.buffer);
              for (let face = 0; face < 12; face++)
                for (let row = 0; row < n; row++)
                  for (let col = 0; col < n; col++) {
                    const v = 1 + ((face * 17 + row * 5 + col * 3) % 253);
                    const y = j < 2 ? row : n - 1 - row;
                    const start = 4 * ((face * n + y) * n + col);
                    if (name === "i16") view.setInt16(start, v);
                    else if (name === "i32") view.setInt32(start, v);
                    else if (name === "f32") view.setFloat32(start, v);
                    else pixel.set([v, v, v, 255], start);
                  }
              gl.texImage3D(
                gl.TEXTURE_2D_ARRAY,
                0,
                gl.RGBA8,
                n,
                n,
                12,
                0,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                pixel,
              );
              const u = configure(programs[j], code, rotation, ratio, 1);
              for (let k = 0; k < 12; k++)
                gl.uniform1i(u("textures_tiles[" + k + "].texture_idx"), k);
              gl.uniform1i(u("tex"), 0);
              gl.uniform1i(u("colormaps"), 1);
              gl.uniform1f(u("num_colormaps"), 1);
              gl.uniform1f(u("scale"), 1);
              gl.uniform1f(u("blank"), -32768);
              gl.uniform1f(u("max_value"), j < 2 ? 1 : 255);
              gl.uniform1f(u("opacity"), 1);
              gl.uniform1f(u("k_gamma"), 1);
              tri.draw();
              const out = new Uint8Array(4 * w * h);
              fb.read(out);
              buffers.push(out);
              let mask = 0,
                bad = 0,
                peak = 0,
                total = 0;
              const values = new Set(),
                mismatches = [];
              for (let b = 0; b < out.length; b += 4) {
                if (out[b + 3] !== bg[b + 3]) mask++;
                if (!out[b + 3]) continue;
                total++;
                values.add(out[b]);
                const err = Math.abs(out[b] - buffers[0][b]);
                if (err > 1) {
                  bad++;
                  if (mismatches.length < 3) {
                    const col = (b / 4) % w,
                      row = Math.floor(b / 4 / w);
                    const x = (2 * col + 1) / w - 1,
                      y = ((2 * row + 1) / h - 1) * ratio;
                    const d = analyticRay(code, x, y);
                    const direction = [2, 0, 1].map(
                      (k) => rotation[k] * d[0] + rotation[k + 3] * d[1] + rotation[k + 6] * d[2],
                    );
                    mismatches.push({
                      col,
                      row,
                      x,
                      y,
                      direction,
                      observed: out[b],
                      expected: buffers[0][b],
                    });
                  }
                }
                peak = Math.max(peak, err);
              }
              channels.push({ name, total, mask, bad, peak, colors: values.size, mismatches });
            }
            result.data.push({ code, channels });
          }
          fb.dispose();
          tri.dispose();
        }
        return result;
      },
      { test, keys, projection, sources },
    );
    return { version, ...data };
  },
  { handler: (url) => allowed[url] },
);
await fs.writeFile(
  [engine, test, which].join("-") + ".json",
  JSON.stringify(results, null, 2) + "\n",
);
for (const row of results.data)
  if (row.all)
    console.log(
      row.code,
      row.mode,
      row.w,
      "miss/extra/fold",
      row.missing,
      row.extra,
      row.fold,
      "rms/peak deg",
      row.all.rms.toPrecision(4),
      row.all.peak.toPrecision(4),
    );
  else console.log(JSON.stringify(row));
