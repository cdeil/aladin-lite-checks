import assert from 'node:assert/strict';

// Single primary FITS HDU. Callers supply big-endian samples. Frequency at
// CRPIX3=1 is the first bin centre. CDELT3 gives d(frequency)/d(pixel).
export function cubeFile({bitpix, naxis:[nx,ny,nz], firstHz, step, trim}, data) {
  assert.equal(data.length, nx*ny*nz*Math.abs(bitpix)/8);
  const values = {
    SIMPLE:'T', BITPIX:bitpix, NAXIS:3, NAXIS1:nx, NAXIS2:ny, NAXIS3:nz,
    BUNIT:"'count'", CTYPE3:"'FREQ-LOG'", CUNIT3:"'Hz'",
    CRPIX3:1, CRVAL3:firstHz, CDELT3:firstHz * step,
  };
  if (trim) [values.TRIM1, values.TRIM2, values.TRIM3] = trim;
  const cards = Object.entries(values).map(([keyword,value]) => {
    const field = String(value).startsWith("'") ? value : String(value).toUpperCase().padStart(20);
    return (keyword.padEnd(8) + '= ' + field).padEnd(80);
  });
  const cube = Buffer.alloc(2880 * (1 + Math.ceil(data.length / 2880)));
  cube.write((cards.join('') + 'END').padEnd(2880), 'ascii');
  data.copy(cube,2880);
  return cube;
}

export const spectralOrder = 8;
export const c = 299_792_458;
export const frequency = i => 10 ** (-18 + 56 * i / (2 ** (spectralOrder + 1)));
