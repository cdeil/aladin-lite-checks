# A Galactic cube in two sky frames

Each check compares [the HiPS3D proposal at eb9e826f](https://github.com/cds-astro/aladin-lite/commit/eb9e826f4710a9e4a50a8c0173788b3581964016) with one change.

- [Map projection](https://github.com/cdeil/aladin-lite/commit/5ef66b2c59546ef7799d3576948e2ec65eb3fc2c)
  rotates survey vertices into the camera frame before subdivision and projection.
- [Spectrum lookup](https://github.com/cdeil/aladin-lite/commit/1a950300bd17b87dcdb42b6a5e4531c68406a5fc)
  rotates the ICRS target into the survey frame for sampling and the selected cell's corners back into ICRS for display.

## Reproduce

Follow the [capture prerequisites](../capture/README.md), then run from the checks checkout.

```sh
git -C "$aladin_sources" fetch https://github.com/cds-astro/aladin-lite.git \
  eb9e826f4710a9e4a50a8c0173788b3581964016
git -C "$aladin_sources" fetch https://github.com/cdeil/aladin-lite.git \
  5ef66b2c59546ef7799d3576948e2ec65eb3fc2c 1a950300bd17b87dcdb42b6a5e4531c68406a5fc
sh tools/cube-frames/run.sh "$aladin_sources" /path/to/scratch/cube-frames
```

A third argument overrides `public/checks/cube-frames/captures`. To replay
from built bundles, use `node tools/cube-frames/check.mjs /path/to/scratch/cube-frames /path/to/output`.
The shared builder names the three folders `before` (proposal), `after`
(map fix) and `candidate` (spectrum fix). No viewer bundle ships with this check.

## Independent target

An optional cross-check with Astropy 7.2.0 and astropy-healpix 2.0.1 gives
the NESTED HEALPix pixels and order-2 tile indices for the same sky direction.

```python
from astropy.coordinates import SkyCoord
from astropy_healpix import HEALPix

target = SkyCoord(44.82421875, 26.610097810733922, unit="deg")
for frame, expected in [("galactic", (621023, 151)), ("icrs", (13113, 3))]:
    grid = HEALPix(nside=256, order="nested", frame=frame)
    pixel = int(grid.skycoord_to_healpix(target))
    assert (pixel, pixel // 4096) == expected
```

The Galactic centre of the field is (155.37806°, −28.08769°). Each separate
synthetic survey serves one 64 × 64 × 4 FITS tile. The target and an adjacent
row hold 9, 20, 35 and 13 counts in channel order. This isolates frame selection
from single-row indexing. Two dimmer markers help show the rotation.

## Read the comparison

- **Sky map.** Start with the Galactic survey in the Galactic frame. Switch
  to ICRS without moving the target. For channel 3, 35 counts with cuts
  [0, 40] predict grey 223 within three levels. Read the centre WebGL pixel
  immediately after drawing and check the same shade 30 pixels to the right
  in the screenshot, outside the pink reticle. Both Galactic controls give 222.
  In ICRS the proposal shows the blank grey of 60 and the map fix gives 222.
- **Spectrum.** Match the display to the survey to isolate the lookup.
  The green outline shows the selected cell. The page plots the finite values
  returned to the spectrum widget. The chart overlay is hidden in the screenshots.
  On the Galactic survey, the proposal returns no finite values, and the spectrum
  fix restores all four. On a separate equatorial survey both return all four.

These checks cover one direction in the SIN projection. They do not measure
subpixel accuracy, spectral label alignment or results on observed surveys.
