import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { cubeViewer } from '../capture/cube-viewer.mjs';
import { trim, naxis, cuts, properties, slabs, target, fov } from './cube.mjs';

const [scratchArgument, outputArgument] = process.argv.slice(2);
assert(scratchArgument && outputArgument, 'Usage: node check.mjs <scratch> <output>');
const scratch = resolve(scratchArgument), output = resolve(outputArgument);
await mkdir(output,{recursive:true});
const width = 720, height = 720;
const variants = ['before','after'];
const viewer = await cubeViewer({scratch,variants,properties,slabs,target,fov,width,height,hideSpectrum:true});

// Follow one diagonal of tile 3 across the equatorial region of face 0.
// The angular midpoint is at (45°,30°). Moving by (+d,−d) samples at
// nside=256 leaves declination fixed and increases RA by 2d × 45°/256.
const probes = [
  {id:'negative',value:-1,d:0},
  {id:'positive',value:1,d:14},
  {id:'margin',value:null,d:26},
];
const manifest = {browser:viewer.info,revisions:viewer.revisions,width,height,trim,naxis,cuts,probes};
const screenshots = {};
try {
  for (const v of variants) {
    const {page,loaded} = await viewer.open(v);
    await page.waitForLoadState('networkidle');
    const locations = await page.evaluate(async angles=>{
      for (let i=0; i<30; i++) await new Promise(resolve=>requestAnimationFrame(resolve));
      return angles.map(ra=>Array.from(window.aladin.world2pix(ra,30)));
    },probes.map(({d})=>45+2*d*45/256));
    manifest[v] = v+'.png';
    const png = await page.screenshot({path:join(output,manifest[v])});
    const image = PNG.sync.read(png);
    screenshots[v] = image.data;
    assert.deepEqual([image.width,image.height],[width,height]);
    for (const [i,probe] of probes.entries()) {
      const [x,y] = locations[i].map(Math.round);
      assert(x>0 && y>0 && x<width && y<height);
      if (v==='before') Object.assign(probe,{x,y});
      else assert.deepEqual([x,y],[probe.x,probe.y]);
      const start = 4*(y*width+x);
      probe[v] = Array.from(image.data.slice(start,start+3));
    }
    assert.equal(loaded.size,1);
    await page.close();
  }
  assert.deepEqual(viewer.errors,[]);
  const [negative,positive,margin] = probes;
  assert.deepEqual(negative.before,margin.before);
  assert.deepEqual(margin.after,margin.before);
  assert.deepEqual(positive.after,positive.before);
  for (const probe of [negative,positive]) {
    const expected = 255*(probe.value-cuts[0])/(cuts[1]-cuts[0]);
    assert(probe.after.every(channel=>Math.abs(channel-expected)<=2));
  }
  // Every changed pixel must have gone from the background to the core grey.
  const {before,after} = screenshots;
  let changed = 0;
  for (let i=0; i<before.length; i+=4) {
    if (before.readUInt32LE(i)===after.readUInt32LE(i)) continue;
    for (let c=0; c<3; c++) {
      assert.equal(before[i+c],margin.before[c]);
      assert.equal(after[i+c],negative.after[c]);
    }
    changed++;
  }
  assert(changed>0);
  console.log('Changed pixels',changed);
  await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
} finally {
  await viewer.close();
}
