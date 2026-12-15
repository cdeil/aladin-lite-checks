import {cubeFile,c,frequency} from '../capture/fits.mjs';

// A small synthetic cube. Each 64×64 spatial slice has a distinct constant value.
// Three occupied sample cells span two adjacent four-channel spectral slabs.
export const channels = [
  {cell:246, value:18},
  {cell:247, value:34},
  {cell:248, value:11},
];
export const restFrequencyHz = 1_150_000_000;

// On HEALPix face 0, the nested sample (85,86) at nside=256 is inside
// order-2 tile (1,1), i.e. tile 3. Use a sample centre for the sky target.
const ra = 45 * (1 - 1/256);
const dec = Math.asin(2 * 172 / (3 * 256)) * 180/Math.PI;
export const target = ra + ' ' + dec;
export const properties = `creator_did = ivo://example.test/three-lines
obs_title = Three spectral markers
hips_version = 1.5
dataproduct_type = spectral-cube
hips_frame = equatorial
hips_tile_format = fits
hips_order_hierarchy = 2_6 1_5 0_4
hips_order = 2
hips_order_axis2 = 6
hips_tile_depth = 4
hips_tile_width = 64
hips_pixel_bitpix = -32
hips_bunit = count
hips_pixel_cut = 0 40
hips_initial_ra = ${ra}
hips_initial_dec = ${dec}
hips_initial_fov = 1
hips_initial_freq = ${frequency(246.5)}
obs_restfreq = ${restFrequencyHz}
em_min = ${c / frequency(249)}
em_max = ${c / frequency(246)}
`;

function fits(slots, firstHz, step) {
  const data = Buffer.alloc(64*64*4*4);
  for (const [k,value] of slots.entries()) {
    const sample = Buffer.alloc(4);
    sample.writeFloatBE(value);
    data.fill(sample,k*16384,(k+1)*16384);
  }
  return cubeFile({bitpix:-32,naxis:[64,64,4],firstHz,step},data);
}

export const slabs = new Map();
for (const depth of [2,1,0]) {
  const stride = 2 ** (2-depth);
  const tile = depth === 2 ? 3 : 0;
  const bins = new Set(channels.map(({cell}) => Math.floor(cell / (4*stride))));
  for (const bin of bins) {
    const slots = Array.from({length:4}, (_,k) => {
      const covered = channels.filter(({cell}) => Math.floor(cell / stride) === 4*bin+k);
      return covered.length ? covered.reduce((s,ch)=>s+ch.value,0)/covered.length : NaN;
    });
    const firstHz = frequency((4*bin+0.5)*stride);
    const step = 56 * Math.LN10 / 512 * stride;
    const directory = 10 * Math.floor(bin/10);
    slabs.set('/sky/Norder'+depth+'_'+(depth+4)+'/Dir0_'+directory+'/Npix'+tile+'_'+bin+'.fits',
      fits(slots,firstHz,step));
  }
}
