import { TILE, FRAMES, MAX_LAYERS, FLOATS, MODES, check, pixels, yieldBrowser } from "./scene.mjs";
import { glsl } from "./shaders.mjs";

export async function webgl(meshes, quality, filter, aligned) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const gl = check(
    canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    }),
    "Missing WebGL2",
  );
  const debug = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  check(!/swiftshader|llvmpipe|software/i.test(renderer), "Software renderer: " + renderer);
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if (quality) check(gl.getExtension("EXT_color_buffer_float"), "Missing RGBA32F rendering");
  function verify() {
    check(!gl.isContextLost(), "WebGL2 context lost");
    const err = gl.getError();
    check(err === gl.NO_ERROR, "WebGL2 error " + err);
  }
  gl.disable(gl.DITHER);
  gl.clearColor(0, 0, 0, 0);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const align = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT);
  const stride = align * Math.ceil((FLOATS * 4) / align);
  const ubo = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
  gl.bufferData(gl.UNIFORM_BUFFER, FRAMES * MAX_LAYERS * stride, gl.DYNAMIC_DRAW);
  const filtering = filter === "linear" ? gl.LINEAR : gl.NEAREST;
  const textures = Array.from({ length: MAX_LAYERS }, (_, k) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, TILE, TILE, 12);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, filtering);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, filtering);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      0,
      TILE,
      TILE,
      12,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels(k, aligned),
    );
    return tex;
  });
  const vaos = {};
  for (const mode of MODES) {
    const { v, i } = meshes[mode];
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, i, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    vaos[mode] = vao;
  }
  function program(analytic, diagnostic, fused = false) {
    const src = glsl(analytic, diagnostic, fused);
    const p = gl.createProgram();
    function attach(type, code) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      check(gl.getShaderParameter(s, gl.COMPILE_STATUS), gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    attach(gl.VERTEX_SHADER, src.vertex);
    attach(gl.FRAGMENT_SHADER, src.fragment);
    gl.linkProgram(p);
    check(gl.getProgramParameter(p, gl.LINK_STATUS), gl.getProgramInfoLog(p));
    gl.useProgram(p);
    gl.uniformBlockBinding(p, gl.getUniformBlockIndex(p, "Camera"), 0);
    if (!diagnostic) gl.uniform1i(gl.getUniformLocation(p, "tiles"), 0);
    if (fused) {
      for (const [k, name] of ["secondFace", "thirdFace", "fourthFace"].entries()) {
        gl.uniform1i(gl.getUniformLocation(p, name), k + 1);
        gl.activeTexture(gl.TEXTURE1 + k);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures[k + 1]);
      }
      gl.activeTexture(gl.TEXTURE0);
    }
    return p;
  }
  const pipelines = [false, true].map((a) => [
    program(a, false),
    quality ? program(a, true) : null,
    aligned ? program(a, false, true) : null,
  ]);
  verify();
  function target(w, h, diagnostic = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, diagnostic ? gl.RGBA32F : gl.RGBA8, w, h);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    check(
      gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE,
      "Incomplete framebuffer",
    );
    return {
      fbo,
      destroy() {
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
      },
    };
  }
  const q = ext && gl.createQuery();
  async function elapsed() {
    const end = performance.now() + 5000;
    do {
      await yieldBrowser();
      verify();
      check(!gl.getParameter(ext.GPU_DISJOINT_EXT), "Disjoint timer");
      if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))
        return gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
    } while (performance.now() < end);
    throw Error("Timed out waiting for GL timer");
  }
  function size(w, h, diagnostic = false) {
    const n = quality ? 1 : FRAMES;
    const targets = Array.from({ length: n }, () => target(w, h, diagnostic));
    const dst = new Uint8Array(4);
    gl.viewport(0, 0, w, h);
    if (diagnostic) gl.disable(gl.BLEND);
    else gl.enable(gl.BLEND);
    verify();
    function render(mode, layers, uniforms, timer, fused) {
      const draw = layers > 0;
      if (draw) {
        gl.bindBuffer(gl.UNIFORM_BUFFER, ubo);
        gl.bufferSubData(gl.UNIFORM_BUFFER, 0, uniforms);
        gl.useProgram(pipelines[+(mode === "analytic")][fused ? 2 : +diagnostic]);
        gl.bindVertexArray(vaos[mode]);
      }
      if (timer) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      for (let f = 0; f < n; f++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[f].fbo);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (let k = 0; k < (fused ? 1 : layers); k++) {
          gl.bindBufferRange(gl.UNIFORM_BUFFER, 0, ubo, (f * layers + k) * stride, 4 * FLOATS);
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures[k]);
          gl.drawElements(gl.TRIANGLES, meshes[mode].i.length, gl.UNSIGNED_SHORT, 0);
        }
      }
      if (timer) gl.endQuery(ext.TIME_ELAPSED_EXT);
    }
    async function batch(mode, layers, uniforms, timer = false, fused = false) {
      const start = performance.now();
      if (mode !== "sync") render(mode, layers, uniforms, timer, fused);
      const record = performance.now() - start;
      gl.readPixels(w / 2, h / 2 - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dst);
      const wall = performance.now() - start;
      verify();
      if (layers > 0) check(dst[3] === 255, "Bad GL alpha " + dst);
      if (mode === "clear")
        check(
          dst.every((x) => x === 0),
          "Bad GL clear " + dst,
        );
      const gpu = timer ? await elapsed() : null;
      return { wall, gpu, record };
    }
    async function probes() {
      const out = [];
      for (const { fbo } of targets) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.readPixels(w / 2, h / 2 - 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dst);
        out.push([...dst]);
      }
      verify();
      return out;
    }
    async function image(mode, layers, uniforms, fused = false) {
      render(mode, layers, uniforms, false, fused);
      const data = diagnostic ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, diagnostic ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
      verify();
      // Canonical images use row 0 at the top.
      const row = new data.constructor(4 * w);
      for (let y = 0; y < h / 2; y++) {
        const a = y * 4 * w,
          b = (h - 1 - y) * 4 * w;
        row.set(data.subarray(a, a + 4 * w));
        data.copyWithin(a, b, b + 4 * w);
        data.set(row, b);
      }
      return data;
    }
    return {
      batch,
      image,
      probes,
      destroy() {
        for (const t of targets) t.destroy();
      },
    };
  }
  return { size, stride, verify, info: { renderer, timer: !!ext, stride } };
}
