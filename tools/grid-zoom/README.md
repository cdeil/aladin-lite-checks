# Declination labels across a small zoom

A reproduction of the label symptom in [Aladin Lite issue #379](https://github.com/cds-astro/aladin-lite/issues/379)
using only the coordinate grid and a blank synthetic survey. The left
and right panels use the same location and scale. The columns differ
only in whether the [patch](grid-zoom.patch) is applied.

![Two different parallels with the same label before the fix](../../public/checks/grid-zoom/captures/grid-zoom.png)

The yellow cross marks RA 25.795°, Dec −59°18′00″ in ICRS. The projection
is SIN. Reduce the field from 1.40° to 1.35° and watch the nearest parallel
move from above to below the cross as the grid spacing changes. The two
lines are five arcminutes apart. Both have the label `-59 17 60.000`
on [develop at 7cf8b0f0](https://github.com/cds-astro/aladin-lite/commit/7cf8b0f0d31903c5328c44121fef901f45b1f234).

| Field | Closest parallel | Measured Dec | Corrected label |
| --- | --- | --- | --- |
| 1.40° | −59°15′ | −59.24969° | `-59 15 00.000` |
| 1.35° | −59°20′ | −59.33375° | `-59 20 00.000` |

The capture takes one screenshot of four real viewers. In each viewer
the script finds the nearest grid crossing on the centre column from
the image and prints its declination using `pix2world`. Pixel sampling
and straight-line approximations to curved parallels limit this reading.

## Reproduce

From this repository’s root, use the [capture requirements](../capture/README.md),
Node 26 and the locked browser packages. Set `ALADIN_LITE` to a local
Aladin Lite clone with [the pinned source](https://github.com/cds-astro/aladin-lite/commit/7cf8b0f0d31903c5328c44121fef901f45b1f234)
and `SCRATCH` to a fresh directory outside either checkout. The build helper
archives the source twice, applies the patch to one archive, runs the
native WebGL2 tests and builds both WASM modules and their ES bundles.
The clone remains unchanged.

```sh
bun install --frozen-lockfile
node_modules/.bin/playwright install chromium
sh tools/grid-zoom/build.sh "$ALADIN_LITE" "$SCRATCH"
node tools/grid-zoom/zoom.mjs "$SCRATCH/develop.js" "$SCRATCH/stable.js" "$SCRATCH/grid-zoom.png"
```

With two equivalent local ES modules, run just the last command, substituting
their paths. The script runs headless Chromium and blocks external requests.
The [page](../../checks/grid-zoom/index.html) crops a single 1338 × 820 capture
with SVG view boxes. Check the framing if fonts or raster positions change.

## Source notices

The patch changes grid steps and angle formatting in Aladin Lite by
Thomas Boch, Matthieu Baumann and contributors. The
[Rust package](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/core/Cargo.toml#L1-L8)
declares BSD-3-Clause. The patch also adds a browser regression test.
See the [source notices and licence texts](../pixel-rays/README.md#source-notices)
for the same revision. No viewer bundle or survey data is distributed here.
