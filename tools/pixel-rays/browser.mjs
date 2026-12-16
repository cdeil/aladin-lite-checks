import { createServer } from "node:http";
import fs from "node:fs/promises";
const { chromium, webkit } = await import(process.env.PW || "playwright-core");
export async function inBrowser(browserName, operation, options = {}) {
  const { handler, viewport = { width: 640, height: 400 }, dpr = 1 } = options;
  const server = createServer(async (req, res) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
    try {
      if (req.method !== "GET") return res.writeHead(403).end();
      if (req.url === "/")
        return res
          .writeHead(200, { "Content-Type": "text/html" })
          .end('<!doctype html><meta charset="utf-8"><title>WebGL2 sky test</title>');
      const response = await handler?.(req.url);
      if (!response) return res.writeHead(404).end();
      const contents = response.file ? await fs.readFile(response.file) : response.body;
      res.writeHead(200, { "Content-Type": response.mime }).end(contents);
    } catch (e) {
      console.error(e.message);
      res.writeHead(500).end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await (browserName === "webkit"
    ? webkit.launch({ headless: true })
    : chromium.launch({
        channel: "chromium",
        chromiumSandbox: true,
        headless: true,
        args: [
          "--enable-gpu",
          "--mute-audio",
          "--disable-background-networking",
          "--disable-component-update",
          "--no-first-run",
        ],
      }));
  const timer = setTimeout(() => browser.close(), 90000);
  try {
    const page = await browser.newPage({
      serviceWorkers: "block",
      viewport,
      deviceScaleFactor: dpr,
    });
    await page.route("**/*", (r) =>
      r
        .request()
        .url()
        .startsWith(origin + "/")
        ? r.continue()
        : r.abort(),
    );
    page.on("console", (m) => {
      if (["warning", "error"].includes(m.type())) console.error(m.text().slice(0, 280));
    });
    page.on("pageerror", (e) => console.error(e.message.slice(0, 240)));
    await page.goto(origin);
    return await operation(page, { origin, version: browser.version() });
  } finally {
    clearTimeout(timer);
    await browser.close();
    server.close();
  }
}
