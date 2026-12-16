import { TILE, FRAMES, MAX_LAYERS, FLOATS, MODES, check, pixels } from "./scene.mjs";
import { wgsl } from "./shaders.mjs";

export async function webgpu(meshes, quality, filter, aligned) {
  let adapter;
  let attempt = 0;
  for (const options of [
    { powerPreference: "high-performance" },
    {},
    { featureLevel: "compatibility" },
  ]) {
    attempt++;
    adapter = await navigator.gpu?.requestAdapter(options);
    if (adapter) break;
  }
  check(adapter, "Missing WebGPU adapter");
  const { vendor, architecture, device, description, isFallbackAdapter } = adapter.info;
  check(
    !isFallbackAdapter && !/swiftshader|llvmpipe|software/i.test(architecture + " " + description),
    "Software adapter",
  );
  const ts = adapter.features.has("timestamp-query");
  const d = await adapter.requestDevice({ requiredFeatures: ts ? ["timestamp-query"] : [] });
  let error;
  d.lost.then((e) => {
    error = "Device lost: " + e.message;
  });
  d.addEventListener("uncapturederror", (e) => {
    error = e.error.message;
  });
  const verify = () => check(!error, error);
  d.pushErrorScope("validation");
  const align = d.limits.minUniformBufferOffsetAlignment;
  const stride = align * Math.ceil((FLOATS * 4) / align);
  const buffer = (size, usage) => d.createBuffer({ size, usage });
  const ubo = buffer(
    FRAMES * MAX_LAYERS * stride,
    GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  );
  const layout = d.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
        buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: FLOATS * 4 },
      },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: "2d-array" } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
    ],
  });
  const sampler = d.createSampler({ magFilter: filter, minFilter: filter });
  const views = [];
  const groups = Array.from({ length: MAX_LAYERS }, (_, k) => {
    const size = [TILE, TILE, 12];
    const texture = d.createTexture({
      size,
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    d.queue.writeTexture(
      { texture },
      pixels(k, aligned),
      { bytesPerRow: TILE * 4, rowsPerImage: TILE },
      size,
    );
    views.push(texture.createView({ dimension: "2d-array" }));
    return d.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: ubo, size: FLOATS * 4 } },
        { binding: 1, resource: views[k] },
        { binding: 2, resource: sampler },
      ],
    });
  });
  const streams = {};
  function upload(data, usage) {
    const b = d.createBuffer({ size: (data.byteLength + 3) & ~3, usage, mappedAtCreation: true });
    new data.constructor(b.getMappedRange()).set(data);
    b.unmap();
    return b;
  }
  for (const key of MODES) {
    const { v, i } = meshes[key];
    streams[key] = {
      vertex: upload(v, GPUBufferUsage.VERTEX),
      index: upload(i, GPUBufferUsage.INDEX),
      count: i.length,
    };
  }
  const pipelines = [];
  const pipelineLayout = d.createPipelineLayout({ bindGroupLayouts: [layout] });
  let fusedLayout, extras;
  if (aligned) {
    const more = views.slice(1);
    const extraLayout = d.createBindGroupLayout({
      entries: more.map((_, binding) => ({
        binding,
        visibility: GPUShaderStage.FRAGMENT,
        texture: { viewDimension: "2d-array" },
      })),
    });
    extras = d.createBindGroup({
      layout: extraLayout,
      entries: more.map((resource, binding) => ({ binding, resource })),
    });
    fusedLayout = d.createPipelineLayout({ bindGroupLayouts: [layout, extraLayout] });
  }
  const blend = {
    color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
    alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
  };
  for (const analytic of [false, true]) {
    const variants = [];
    for (const variant of [0, 1, 2]) {
      const diag = variant === 1,
        fused = variant === 2;
      if ((diag && !quality) || (fused && !aligned)) continue;
      const module = d.createShaderModule({ code: wgsl(analytic, diag, fused) });
      const errors = (await module.getCompilationInfo()).messages.filter((m) => m.type === "error");
      check(!errors.length, errors.map((m) => m.lineNum + " " + m.message).join("\n"));
      variants[variant] = await d.createRenderPipelineAsync({
        layout: fused ? fusedLayout : pipelineLayout,
        vertex: {
          module,
          entryPoint: "vertex",
          buffers: [
            {
              arrayStride: 20,
              attributes: [
                { shaderLocation: 0, offset: 0, format: "float32x2" },
                { shaderLocation: 1, offset: 8, format: "float32x3" },
              ],
            },
          ],
        },
        fragment: {
          module,
          entryPoint: "fragment",
          targets: [diag ? { format: "rgba32float" } : { format: "rgba8unorm", blend }],
        },
      });
    }
    pipelines.push(variants);
  }
  const querySet = ts ? d.createQuerySet({ type: "timestamp", count: 2 }) : null;
  const resolve = ts ? buffer(16, GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC) : null;
  const read = buffer(272, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
  const setupError = await d.popErrorScope();
  check(!setupError, setupError?.message);
  verify();
  function size(w, h, diagnostic = false) {
    const n = quality ? 1 : FRAMES;
    const format = diagnostic ? "rgba32float" : "rgba8unorm";
    const targets = Array.from({ length: n }, () =>
      d.createTexture({
        size: [w, h],
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      }),
    );
    const passes = targets.map((t) => ({
      colorAttachments: [
        {
          view: t.createView(),
          clearValue: [0, 0, 0, 0],
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    }));
    const timed = passes.map((pass, i) => {
      if (i === 0) return { ...pass, timestampWrites: { querySet, beginningOfPassWriteIndex: 0 } };
      if (i === n - 1) return { ...pass, timestampWrites: { querySet, endOfPassWriteIndex: 1 } };
      return pass;
    });
    function render(cmd, mode, layers, uniforms, timer, fused) {
      if (layers > 0) d.queue.writeBuffer(ubo, 0, uniforms);
      for (let f = 0; f < n; f++) {
        const pass = cmd.beginRenderPass((timer ? timed : passes)[f]);
        if (layers > 0) {
          const s = streams[mode];
          pass.setPipeline(pipelines[+(mode === "analytic")][fused ? 2 : +diagnostic]);
          pass.setVertexBuffer(0, s.vertex);
          pass.setIndexBuffer(s.index, "uint16");
          if (fused) pass.setBindGroup(1, extras);
          for (let k = 0; k < (fused ? 1 : layers); k++) {
            pass.setBindGroup(0, groups[k], [(f * layers + k) * stride]);
            pass.drawIndexed(s.count);
          }
        }
        pass.end();
      }
    }
    async function batch(mode, layers, uniforms, timer = false, fused = false) {
      const start = performance.now();
      const cmd = d.createCommandEncoder();
      if (mode !== "sync") render(cmd, mode, layers, uniforms, timer, fused);
      if (timer) {
        cmd.resolveQuerySet(querySet, 0, 2, resolve, 0);
        cmd.copyBufferToBuffer(resolve, 0, read, 256, 16);
      }
      cmd.copyTextureToBuffer(
        { texture: targets[n - 1], origin: [w / 2, h / 2] },
        { buffer: read },
        [1, 1],
      );
      d.queue.submit([cmd.finish()]);
      const record = performance.now() - start;
      await read.mapAsync(GPUMapMode.READ);
      const mapped = read.getMappedRange();
      const dst = new Uint8Array(mapped, 0, 4);
      const alpha = dst[3];
      const wall = performance.now() - start;
      verify();
      if (layers > 0) check(alpha === 255, "Bad WebGPU alpha " + dst);
      if (mode === "clear")
        check(
          dst.every((x) => x === 0),
          "Bad WebGPU clear " + dst,
        );
      let gpu = null;
      if (timer) {
        const [a, b] = new BigUint64Array(mapped, 256, 2);
        check(b >= a, "Invalid timestamp range");
        gpu = Number(b - a) / 1e6;
      }
      read.unmap();
      return { wall, gpu, record };
    }
    async function probes() {
      const out = buffer(256 * n, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
      const cmd = d.createCommandEncoder();
      for (let f = 0; f < n; f++) {
        cmd.copyTextureToBuffer(
          { texture: targets[f], origin: [w / 2, h / 2] },
          { buffer: out, offset: f * 256 },
          [1, 1],
        );
      }
      d.queue.submit([cmd.finish()]);
      await out.mapAsync(GPUMapMode.READ);
      const data = new Uint8Array(out.getMappedRange());
      const probes = targets.map((_, f) => [...data.subarray(256 * f, 256 * f + 4)]);
      out.unmap();
      out.destroy();
      verify();
      return probes;
    }
    async function image(mode, layers, uniforms, fused = false) {
      const cmd = d.createCommandEncoder();
      render(cmd, mode, layers, uniforms, false, fused);
      const bytesPerRow = 4 * w * (diagnostic ? 4 : 1);
      const out = buffer(bytesPerRow * h, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
      cmd.copyTextureToBuffer({ texture: targets[0] }, { buffer: out, bytesPerRow }, [w, h]);
      d.queue.submit([cmd.finish()]);
      await out.mapAsync(GPUMapMode.READ);
      const data = diagnostic
        ? new Float32Array(out.getMappedRange()).slice()
        : new Uint8Array(out.getMappedRange()).slice();
      out.unmap();
      out.destroy();
      verify();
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
  return {
    size,
    stride,
    verify,
    info: {
      vendor,
      architecture,
      device,
      description,
      isFallbackAdapter,
      timer: ts,
      stride,
      attempt,
    },
  };
}
