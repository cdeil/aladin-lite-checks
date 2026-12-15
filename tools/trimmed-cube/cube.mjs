import { cubeFile, c, frequency } from '../capture/fits.mjs';

// A stored 40×40 block at (12,12) of a 64×64 tile. The same image
// occupies the last two slices. No BLANK sentinel is declared.
export const trim = [12,12,2], naxis = [40,40,2], cuts = [-5,1];
const data = Buffer.alloc(40*40*2*2);
for (let i=0; i<data.length/2; i++) {
  const x = i%40, y = Math.floor(i/40)%40;
  const core = x>=12 && x<28 && y>=12 && y<28;
  data.writeInt16BE(core ? -1 : 1, 2*i);
}
const tile = cubeFile({bitpix:16,naxis,trim,firstHz:frequency(246.5),step:56*Math.LN10/512},data);
export const slabs = new Map([['/sky/Norder2_6/Dir0_60/Npix3_61.fits',tile]]);
export const target = '45 +30';
export const fov = 20;
export const properties = `creator_did = ivo://example.test/trimmed
obs_title = Signed integer tile
hips_version = 1.5
dataproduct_type = spectral-cube
hips_frame = equatorial
hips_tile_format = fits
hips_order_hierarchy = 2_6 1_5 0_4
hips_order = 2
hips_order_axis2 = 6
hips_tile_depth = 4
hips_tile_width = 64
hips_pixel_bitpix = 16
hips_bunit = count
hips_pixel_cut = ${cuts.join(' ')}
hips_initial_ra = 45
hips_initial_dec = 30
hips_initial_fov = ${fov}
hips_initial_freq = ${frequency(246.5)}
em_min = ${c / frequency(248)}
em_max = ${c / frequency(246)}
`;
