import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
import { check } from "./scene.mjs";

const { chromium, webkit } = await import(process.env.PW || "playwright-core");
const root = dirname(fileURLToPath(import.meta.url));
const [
  job = "smoke",
  out = join(homedir(), "data", "aladin-lite-checks", "tasks", "bench-results", "nearest"),
  browserName = "chromium",
  apis = "both",
  filter = "nearest",
  layout = "independent",
] = process.argv.slice(2);
check(
  ["smoke", "quality", "trial", "timing", "depth"].includes(job),
  "Expected smoke, quality, trial, timing or depth",
);
check(["chromium", "webkit"].includes(browserName), "Expected chromium or webkit");
check(["both", "gl", "gpu"].includes(apis), "Expected both, gl or gpu");
check(["nearest", "linear"].includes(filter), "Expected nearest or linear");
check(["independent", "aligned"].includes(layout), "Expected independent or aligned");
const aligned = layout === "aligned";
const long = job === "depth";
const quality = job === "quality";
const widths = long ? [3200] : quality || job === "smoke" ? [1280] : [1280, 3200];
const [warmup, samples, timers, pairs] = long
  ? [2, 7, 5, 4]
  : job === "timing"
    ? [3, 11, 7, 6]
    : job === "trial"
      ? [2, 5, 4, 1]
      : [1, 2, 2, 1];
const files = {};
const repo = process.env.AIT_CHECKS || join(root, "..", "..");
const captures = (name, file) => join(repo, "public", "checks", name, "captures", "AIT", file);
for (const name of ["bench", "gl", "gpu", "scene", "shaders"])
  files["/" + name + ".mjs"] = join(root, name + ".mjs");
for (const mode of ["base", "shared"])
  for (const ext of ["f32", "u16"]) {
    const source = mode === "base" ? "hips-rim" : "projection-mesh";
    const file = ext === "u16" ? "indices.u16" : mode === "base" ? "before.f32" : "after.f32";
    files["/geometry/" + mode + "." + ext] = captures(source, file);
  }
await mkdir(out, { recursive: true });
let captureApi;
const server = createServer(async (req, res) => {
  try {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    if (req.url === "/" && req.method === "GET") {
      res.setHeader("Content-Type", "text/html");
      res.end('<!doctype html><title>Projection benchmark</title><link rel="icon" href="data:,">');
      return;
    }
    if (Object.hasOwn(files, req.url) && req.method === "GET") {
      res.setHeader(
        "Content-Type",
        req.url.endsWith(".mjs") ? "text/javascript" : "application/octet-stream",
      );
      res.end(await readFile(files[req.url]));
      return;
    }
    const match = /^\/image\/(1280)\/(base|shared|analytic)\/(1|4)\/(dir|rgb|fused)$/.exec(req.url);
    if (quality && captureApi && match && req.method === "POST" && req.headers.origin === origin) {
      const [, w, mode, layers, type] = match;
      const size = ((w * w) / 2) * 4 * (type === "dir" ? 4 : 1);
      check(+req.headers["content-length"] === size, "Unexpected image length");
      const path = join(out, [captureApi, w, mode, layers, type].join("."));
      const bytes = Buffer.alloc(size);
      let offset = 0;
      for await (const block of req) {
        check(offset + block.length <= size, "Oversized image");
        bytes.set(block, offset);
        offset += block.length;
      }
      check(offset === size, "Short image");
      await writeFile(path, bytes);
      res.end("ok");
      return;
    }
    res.writeHead(404);
    res.end();
  } catch (e) {
    console.error(e.message);
    res.writeHead(500);
    res.end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port;

async function session(api, seed, orderedWidths) {
  const started = Date.now();
  const args = [
    "--enable-gpu",
    "--mute-audio",
    "--disable-background-networking",
    "--disable-component-update",
    "--no-first-run",
  ];
  if (process.platform === "linux") {
    args.push("--use-angle=vulkan");
    if (api === "gpu") args.push("--enable-features=Vulkan");
  }
  const browser = await (browserName === "chromium"
    ? chromium.launch({ channel: "chromium", chromiumSandbox: true, headless: true, args })
    : webkit.launch({ headless: true }));
  const timer = setTimeout(() => browser.close(), 120000);
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    await page.route("**/*", (r) =>
      r
        .request()
        .url()
        .startsWith(origin + "/")
        ? r.continue()
        : r.abort(),
    );
    page.on("console", (m) => {
      if (["warning", "error"].includes(m.type())) console.error(m.text().slice(0, 320));
    });
    page.on("pageerror", (e) => console.error(e.message.slice(0, 240)));
    captureApi = api;
    await page.goto(origin);
    const data = await page.evaluate(async (opts) => (await import("./bench.mjs")).run(opts), {
      api,
      quality,
      filter,
      aligned,
      long,
      widths: orderedWidths,
      seed,
      warmup,
      samples,
      timers,
    });
    data.browser = browser.version();
    data.args = browserName === "chromium" ? args : [];
    console.log(
      api,
      seed,
      data.browser,
      JSON.stringify(data.info),
      ((Date.now() - started) / 1000).toFixed(1) + "s",
    );
    return data;
  } finally {
    captureApi = null;
    clearTimeout(timer);
    await browser.close();
  }
}

const report = {
  job,
  filter,
  layout,
  browserName,
  platform: process.platform,
  warmup,
  samples,
  timers,
  pairs,
  runs: [],
};
try {
  // Reserve this job before the first image arrives. An interrupted or
  // single-API run must never mix images with a previous completed run.
  await writeFile(join(out, job + ".json"), JSON.stringify(report) + "\n", { flag: "wx" });
  for (let i = 0; i < pairs; i++) {
    const list = apis === "both" ? ([0, 3, 4].includes(i) ? ["gl", "gpu"] : ["gpu", "gl"]) : [apis];
    for (const api of list) {
      const run = await session(api, 123 + i * 101, i % 2 ? widths.slice().reverse() : widths);
      report.runs.push(run);
      await writeFile(join(out, job + ".json"), JSON.stringify(report, null, 2) + "\n");
      await wait(250);
    }
  }
} finally {
  server.close();
}
