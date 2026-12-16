import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { cubeViewer } from '../capture/cube-viewer.mjs';
import { c, cubeFile } from '../capture/fits.mjs';

const [scratch, output] = process.argv.slice(2);
assert(scratch && output, 'Pass a build directory and a capture directory');
await mkdir(output, {recursive:true});

const revisions = {};
const icrs = [44.82421875, 26.610097810733922];
// NESTED HEALPix pixels at nside 256. See README for the Astropy check.
const pixels = {galactic:621023, equatorial:13113};
const counts = [9,20,35,13];
const width = 840, height = 462, fov = 2.4;
const first = 1016832;
const hz = i => 10 ** (-18 + 56 * i / 2**21);
const frequency = hz(first + 2.5);

function survey(frame) {
  const pixel = pixels[frame], tile = pixel >> 12;
  // Split interleaved HEALPix bits into the column and bottom-up row in FITS.
  let column = 0, row = 63;
  for (let bit = 0; bit < 6; bit++) {
    column += ((pixel >> (2 * bit + 1)) & 1) << bit;
    row -= ((pixel >> (2 * bit)) & 1) << bit;
  }
  const bytes = Buffer.alloc(64*64*4*4);
  for (let z=0; z<4; z++) {
    for (let y=0; y<64; y++) for (let x=0; x<64; x++) {
      // A bright stripe covers both possible adjacent rows so a one-row
      // indexing difference cannot determine whether the sample is present.
      const dx = x - column, dy = y - row;
      let value = 2;
      if (dx === 0 && (dy === 0 || dy === 1)) value = counts[z];
      if (dx === 2 && dy === 2) value = 19;
      if (dx === -2 && dy === -2) value = 10;
      bytes.writeFloatBE(value, 4 * (z*64*64 + y*64 + x));
    }
  }
  const slab = cubeFile({
    bitpix:-32, naxis:[64,64,4], firstHz:hz(first+.5), step:56*Math.LN10 / 2**21,
  }, bytes);
  const path = '/sky/Norder2_18/Dir0_254200/Npix'+tile+'_254208.fits';
  const properties = `creator_did = ivo://example.test/frames
obs_title = Four channels in ${frame} coordinates
hips_version = 1.5
dataproduct_type = spectral-cube
hips_frame = ${frame}
hips_tile_format = fits
hips_order_hierarchy = 2_18 1_17 0_16
hips_order = 2
hips_order_axis2 = 18
hips_tile_depth = 4
hips_tile_width = 64
hips_pixel_bitpix = -32
hips_bunit = count
hips_pixel_cut = 0 40
hips_initial_freq = ${frequency}
obs_restfreq = 1150000000
em_min = ${c/hz(first+4)}
em_max = ${c/hz(first)}
`;
  return {properties,slabs:new Map([[path,slab]]),tile,path};
}

const samples = [];
let browser;
for (const frame of ['galactic','equatorial']) {
  const fixture = survey(frame);
  const variants = frame === 'galactic' ? ['before','after','candidate'] : ['before','candidate'];
  const viewer = await cubeViewer({
    ...fixture, variants, scratch, width, height, fov, target:icrs.join(' '), hideSpectrum:true,
  });
  try {
    browser = viewer.info;
    for (const variant of variants) {
      const build = {before:'before',after:'map',candidate:'spectrum'}[variant];
      revisions[build] = viewer.revisions[variant];
      const {page,loaded} = await viewer.open(variant);
      await page.waitForLoadState('networkidle');
      await page.evaluate(hz => {
        window.aladin.getBaseImageLayer().setFrequency({value:hz,unit:'Hz'});
      },frequency);
      await page.waitForLoadState('networkidle');
      // Keep the map control and subsequent frame switch in the same viewer.
      const displays = frame === 'equatorial' ? ['icrs'] : build === 'spectrum' ? ['gal'] : ['gal','icrs'];
      for (const display of displays) {
        await page.evaluate(display => {
          const a = window.aladin;
          if (a.view.cooFrame.label.toLowerCase() !== display) a.setFrame(display);
          a.view.requestRedraw();
        },display);
        await page.waitForLoadState('networkidle');
        await page.waitForFunction(() => window.aladin.view.spectraDisplayer.data?.values.length);
        const reading = await page.evaluate(async () => {
          for (let n=0; n<20; n++) await new Promise(resolve=>requestAnimationFrame(resolve));
          const a = window.aladin, view = a.view;
          view.needRedraw = true;
          view.redrawFrame();
          const canvas = view.wasm.canvas();
          const gl = canvas.getContext('webgl2');
          const rgba = new Uint8Array(4);
          gl.readPixels(canvas.width/2, canvas.height/2-1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
          return {
            display:view.cooFrame.label.toLowerCase(),
            center:Array.from(a.getRaDec()),
            fov:a.getFov()[0],
            finite:Array.from(view.spectraDisplayer.data.values).filter(Number.isFinite),
            rgba:Array.from(rgba),
          };
        });
        const image = [frame,display,build].join('-')+'.png';
        const png = PNG.sync.read(await page.screenshot());
        assert.deepEqual([png.width,png.height],[width,height]);
        const {rgba} = reading;
        console.log(image, rgba[0], reading.finite);
        assert.equal(reading.display,display);
        assert(reading.center.every((v,i)=>Math.abs(v-icrs[i])<1e-5));
        assert(Math.abs(reading.fov-fov)<.01);
        assert.deepEqual([...loaded],[fixture.path]);
        const missing = frame==='galactic' && display==='icrs' && build==='before';
        const expected = missing ? 60 : 255 * counts[2] / 40;
        assert(rgba[3]===255 && rgba.slice(0,3).every(v=>Math.abs(v-expected)<=3));
        assert.deepEqual(reading.finite,frame==='galactic' && build!=='spectrum' ? [] : counts);
        // Confirm that the captured sky agrees with WebGL outside the pink reticle.
        const center = 4 * (width * (height / 2) + width / 2);
        const probe = png.data.subarray(center + 4*30, center + 4*31);
        assert.deepEqual(Array.from(probe),rgba);
        await writeFile(join(output,image), PNG.sync.write(png));
        samples.push({frame,display,build,image,tile:fixture.tile,rgba,finite:reading.finite});
      }
      await page.close();
    }
    assert.deepEqual(viewer.errors,[]);
  } finally {
    await viewer.close();
  }
}
const manifest = {browser,revisions,icrs,pixels,counts,fov,samples};
await writeFile(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
