import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PW || "playwright-core");
const root = fileURLToPath(new URL(".", import.meta.url));
const kit = process.env.AIT_CHECKS || join(root, "..", "..", "..");
const [, , mode, direction] = process.argv;
const paced = mode === "paced";
assert(paced || mode === "sustained");

// Expose single-frame submission alongside the unchanged backend's serial batch.
// Keep frame centre samples on the GPU so every paced frame has distinct output.
const extra = {
  gl: `
    const strip = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, strip);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 512, 1);
    const history = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, history);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,strip,0);
    check(gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE, "strip FBO");
    function begin() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, history);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    function submit(i, u, fused) {
      render("shared", 4, u, false, fused);
      gl.bindTexture(gl.TEXTURE_2D, strip);
      gl.copyTexSubImage2D(gl.TEXTURE_2D,0,i,0,w/2,h/2-1,1,1);
      gl.flush();
    }
    function finish(count) {
      const row = new Uint8Array(4 * count);
      gl.bindFramebuffer(gl.FRAMEBUFFER, history);
      gl.readPixels(0,0,count,1,gl.RGBA,gl.UNSIGNED_BYTE,row);
      verify();
      return row;
    }
  `,
  gpu: `
    const strip = d.createTexture({
      size:[512,1], format, usage:GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST
    });
    const output = buffer(2048, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
    function begin() {
      d.queue.writeTexture({texture:strip},new Uint8Array(2048),{bytesPerRow:2048},[512,1]);
    }
    function submit(i, u, fused) {
      const cmd = d.createCommandEncoder();
      render(cmd,"shared",4,u,false,fused);
      cmd.copyTextureToTexture({texture:targets[0],origin:[w/2,h/2]},
                               {texture:strip,origin:[i,0]},[1,1]);
      d.queue.submit([cmd.finish()]);
    }
    async function finish(count) {
      const cmd = d.createCommandEncoder();
      cmd.copyTextureToBuffer({texture:strip},{buffer:output,bytesPerRow:2048},[count,1]);
      d.queue.submit([cmd.finish()]);
      await output.mapAsync(GPUMapMode.READ);
      const row = new Uint8Array(output.getMappedRange(),0,count*4).slice();
      output.unmap();
      verify();
      return row;
    }
  `,
};
const files = new Map([
  ["/", ["text/html", '<!doctype html><title>Energy</title><link rel="icon" href="data:,">']],
  ["/work.mjs", ["text/javascript", await readFile(join(root,"work.mjs"))]],
]);
for (const name of ["gl", "gpu", "scene", "shaders"]) {
  let src = await readFile(join(kit,"tools","bench",name+".mjs"), "utf8");
  if (paced && extra[name]) {
    const key = "    return {\n      batch,";
    assert.equal(src.split(key).length,2,"backend interface changed");
    src = src.replace(key, extra[name] + key + "\n      begin, submit, finish,");
  }
  files.set("/"+name+".mjs",["text/javascript",src]);
}
for (const mesh of ["base","shared"]) {
  const name = mesh === "base" ? "hips-rim" : "projection-mesh";
  for (const ext of ["f32","u16"]) {
    const path = ext === "u16" ? "indices.u16" : mesh === "base" ? "before.f32" : "after.f32";
    const bytes = await readFile(join(kit,"public","checks",name,"captures","AIT",path));
    files.set("/geometry/"+mesh+"."+ext, ["application/octet-stream",bytes]);
  }
}
const images = {};
let nextCapture;
const server = createServer(async (req,res) => {
  try {
    res.setHeader("Cross-Origin-Opener-Policy","same-origin");
    res.setHeader("Cross-Origin-Embedder-Policy","require-corp");
    if (files.has(req.url) && req.method==="GET") {
      const [type,data] = files.get(req.url);
      res.setHeader("Content-Type",type);
      res.end(data);
      return;
    }
    if (nextCapture && req.url === "/rgb/"+nextCapture && req.method==="POST" &&
        req.headers.origin === origin) {
      const id = nextCapture;
      nextCapture = null;
      const n = 3200*1600*4;
      assert.equal(Number(req.headers["content-length"]),n);
      const buf=Buffer.alloc(n);
      let offset=0;
      for await (const chunk of req) {
        assert(offset+chunk.length<=n);
        buf.set(chunk,offset);
        offset+=chunk.length;
      }
      assert.equal(offset,n);
      images[id]=buf;
      res.end("OK");
      return;
    }
    res.writeHead(404).end();
  } catch (e) {
    console.error(e.message);
    res.writeHead(500).end();
  }
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const browsers=[], pages={}, setup={};
const reply = value=>console.log(JSON.stringify(value));
function compare(pair) {
  const a=images[pair[0]], b=images[pair[1]];
  let peak=0, over=0, changed=0, mask=0, disc=0;
  for(let i=0;i<a.length;i+=4) {
    const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
    peak=Math.max(peak,d);
    changed+=d>0;
    over+=d>1;
    mask+=a[i+3]!==b[i+3];
    disc+=a[i+3]===255;
  }
  assert(disc>3.9e6 && disc<4.2e6,"bad disc");
  return {peak,changed,over,mask,disc};
}
try {
  for (const api of (direction==="reverse" ? ["gpu","gl"] : ["gl","gpu"])) {
    const args=["--enable-gpu","--mute-audio","--disable-background-networking",
      "--disable-component-update","--no-first-run","--use-angle=vulkan"];
    if(api==="gpu") args.push("--enable-features=Vulkan");
    const browser=await chromium.launch({channel:"chromium",chromiumSandbox:true,headless:true,args});
    browsers.push(browser);
    const page=await browser.newPage({serviceWorkers:"block"});
    pages[api]=page;
    await page.route("**/*",route=>route.request().url().startsWith(origin+"/")
      ? route.continue() : route.abort());
    page.on("pageerror",e=>console.error(e.message.slice(0,320)));
    await page.goto(origin);
    const info=await page.evaluate(async opts=>(await import("./work.mjs")).init(opts),{api,paced});
    if(api==="gpu") assert(/nvidia/i.test(info.vendor) && !info.isFallbackAdapter);
    else assert(/4060 Ti/i.test(info.renderer));
    setup[api]={info,version:browser.version(),args};
  }
  const go = ({id,...rest})=>pages["AB".includes(id)?"gl":"gpu"].evaluate(
    async opts=>(await import("./work.mjs")).run(opts), {id,fused:"BD".includes(id),...rest});
  for (const id of "ABCD") {
    nextCapture=id;
    await go({id,job:"image"});
  }
  const quality=Object.fromEntries(["AB","CD","AC","BD"].map(pair=>[pair,compare(pair)]));
  for (const id in images) delete images[id];
  reply({setup,quality});
  for await (const line of createInterface({input:process.stdin})) {
    const job=JSON.parse(line);
    if(job.job==="end") break;
    reply(await go(job));
  }
} finally {
  for (const b of browsers) await b.close();
  server.close();
}
