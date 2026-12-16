# Aladin Lite Checks

[Open the checks](https://cdeil.github.io/aladin-lite-checks/) to compare matched
browser captures and inspect the underlying measurements. The skies are synthetic.

- [One sky ray per pixel](https://cdeil.github.io/aladin-lite-checks/checks/pixel-rays/#rim-north-east)
  compares two meshes and a per-pixel inverse on seven projections. Follow
  [a polar source](https://cdeil.github.io/aladin-lite-checks/checks/pixel-rays/#polar-south)
  or compare the spread in [two timing runs](https://cdeil.github.io/aladin-lite-checks/checks/pixel-rays/#timing).
- [Four layers, one draw](https://cdeil.github.io/aladin-lite-checks/checks/render-cost/)
  compares offscreen WebGL2 and WebGPU rendering time, accuracy and board energy.
- [One target, two sky frames](https://cdeil.github.io/aladin-lite-checks/checks/cube-frames/)
  compares two independent fixes on [#408](https://github.com/cds-astro/aladin-lite/pull/408).
  Switch the display coordinates or [read four channels](https://cdeil.github.io/aladin-lite-checks/checks/cube-frames/?case=spectrum)
  from a Galactic cube.
- [Why does the grid jump?](https://cdeil.github.io/aladin-lite-checks/checks/grid-zoom/)
  reproduces a declination label in [#379](https://github.com/cds-astro/aladin-lite/issues/379)
  that seems to move across the centre as the grid spacing changes.
- [Can the PNG locate its stars?](https://cdeil.github.io/aladin-lite-checks/checks/wcs-export/?case=mirror)
  compares seven synthetic stars with positions predicted by the embedded FITS
  header in mirrored, rotated and wide
  [TAN](https://cdeil.github.io/aladin-lite-checks/checks/wcs-export/?case=tan)
  and [SIN](https://cdeil.github.io/aladin-lite-checks/checks/wcs-export/?case=sin) views.
- [HiPS at the poles and rim](https://cdeil.github.io/aladin-lite-checks/checks/projection-mesh/?case=polar-south)
  compares two mesh designs in seven projections, including [near-pole coverage](https://cdeil.github.io/aladin-lite-checks/checks/projection-mesh/#poles)
  and [switch timing, draw timing and buffer sizes](https://cdeil.github.io/aladin-lite-checks/#cost).
- [HiPS distortion at the rim](https://cdeil.github.io/aladin-lite-checks/checks/hips-rim/)
  shows the earlier Hammer–Aitoff fix with unchanged triangle geometry.
- [HiPS without Allsky](https://cdeil.github.io/aladin-lite-checks/checks/tile-fallback/)
  tests small tiles at two zoom levels across three revisions around [#444](https://github.com/cds-astro/aladin-lite/pull/444).
- [Spectral hover labels](https://cdeil.github.io/aladin-lite-checks/checks/spectral-labels/)
  follows three known FITS samples before and after the label fixes to [#408](https://github.com/cds-astro/aladin-lite/pull/408).
- [Missing pixels or a stored −1?](https://cdeil.github.io/aladin-lite-checks/checks/trimmed-cube/)
  compares signed integer pixels with the empty margins of a trimmed cube in [#446](https://github.com/cds-astro/aladin-lite/pull/446).

## Run locally

Install [Bun](https://bun.sh/) and use the pinned dependencies.

```sh
bun install --frozen-lockfile
bun run dev
```

Open the loopback address printed by Vite.

```sh
bun run check
bun run test
bun run build
bunx playwright install chromium
bun run test:browser
```

The build produces a static site in `dist/`. Set `ALADIN_CHECKS_BUILD_DIR` to place it elsewhere and use the same setting when previewing or running browser tests. The built site uses relative asset paths and can be served under a prefix. GitHub Pages serves the root of `gh-pages`, which contains the static build from `main`.

## Reproduce the measurements

The [pixel-ray recipe](tools/pixel-rays/README.md) rebuilds the viewer, captures
the images and includes a separate timing replay. The
[render cost method](tools/bench/METHOD.md) describes the offscreen workloads.
The [grid zoom recipe](tools/grid-zoom/README.md) captures all four views in
one screenshot. The [PNG export recipe](tools/wcs-export/README.md) measures
ring positions in five images and reads their FITS headers with Astropy.

For the other checks, follow the [mesh capture steps](tools/capture/README.md),
[tile fallback steps](tools/tile-fallback/README.md),
[cube frame steps](tools/cube-frames/README.md),
[spectral label steps](tools/spectral-labels/README.md) or
[trimmed cube steps](tools/trimmed-cube/README.md).
The two mesh comparisons share the same [analytic projections](checks/hips-rim/method.md)
and [viewer](checks/hips-rim/viewer.ts). The [projection mesh method](checks/projection-mesh/method.md)
describes the coverage, accuracy and cost measurements.

Regenerate the page's summary after changing the projection captures.

```sh
bun checks/projection-mesh/measure.ts 640 > public/checks/projection-mesh/measurements.json
bun run test
```

Add future checks under `checks/<name>/` and their captured inputs under
`public/checks/<name>/`. Register each page in the Vite build inputs and link it from the index.
