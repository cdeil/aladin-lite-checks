import { MODES, useLongBatch, cameras, geometry, check } from "./scene.mjs";
import { webgl } from "./gl.mjs";
import { webgpu } from "./gpu.mjs";

let backend, scene, paced;
const rgb = rgba => {
  const centre=[];
  for (let i=0;i<rgba.length;i+=4) {
    check(rgba[i+3]===255,"Missing centre at frame "+i/4);
    centre.push((rgba[i]<<16) | (rgba[i+1]<<8) | rgba[i+2]);
  }
  return centre;
};
export async function init(opts) {
  paced=opts.paced;
  if (!paced) useLongBatch();
  const meshes={};
  for (const m of MODES) meshes[m]=await geometry(m);
  backend=await (opts.api==="gl"?webgl:webgpu)(meshes,paced,"nearest",true);
  scene=backend.size(3200,1600);
  return backend.info;
}
async function wait(until) {
  const delay=until-performance.now();
  if (delay>0) await new Promise(resolve=>setTimeout(resolve,Math.ceil(delay)));
}
export async function run({id,job,frames,yaw,fused}) {
  if (job==="image") {
    const data=await scene.image("shared",4,cameras(backend.stride,4,0.417,0,true),fused);
    const r=await fetch("./rgb/"+id,{method:"POST",body:data});
    check(r.ok,"capture failed");
    return true;
  }
  if (job==="probe") return rgb((await scene.probes()).flat());
  const uniforms=frame=>cameras(backend.stride,4,yaw+frame*0.011,0.011,true);
  const start=performance.now();
  if (!paced) {
    check(frames%24===0,"expected whole batches");
    let batches=0;
    for (let i=0;i<frames;i+=24) {
      await scene.batch("shared",4,uniforms(i),false,fused);
      batches++;
    }
    return {frames:24*batches,ms:performance.now()-start};
  }
  check(frames<=512,"strip overflow");
  const launches=[];
  scene.begin();
  for(let i=0;i<frames;i++) {
    await wait(start+i*1000/60);
    const u=uniforms(i);
    launches.push(Math.round((performance.now()-start)*1000));
    scene.submit(i,u,fused);
  }
  const strip=await scene.finish(frames);
  const drained=performance.now()-start;
  await wait(start+frames*1000/60);
  return {frames:launches.length,ms:performance.now()-start,drained,
    launchUs:launches,centres:rgb(strip)};
}
