# A sky direction at every pixel

This is a WebGL2 experiment for Aladin Lite’s wide-field 2D HiPS pass.
The common input is a synthetic Gaussian sky. Keep two questions separate.

- Which direction does the shader sample? This can be measured directly.
- Where does a compact source land in the viewer? Texture sampling, transfer
  and browser compositing also affect this image.

## Reproduce

Use the [capture requirements](../capture/README.md) with a local checkout
of Aladin Lite containing both revisions, the locked Bun dependencies in this
repository, Node 26 and hardware-accelerated Playwright Chromium and WebKit.
The direct comparison needs WebGL2 and EXT_color_buffer_float. The screenshots
and wall timings use WebKit. All test pages serve only synthetic inputs and
the local builds on loopback. The source checkout stays unchanged.

From the root of this repository, pass the path to the checkout, a new empty
scratch directory for builds and raw captures, and optionally the output JSON.
Without the last argument the script replaces
`checks/pixel-rays/recording.json`.

```sh
sh tools/pixel-rays/run.sh "$ALADIN_LITE" "$SCRATCH" "$SCRATCH/recording.json"
```

To keep an independent repeat, run the same recipe in another empty
directory and save its raw timing arrays separately.

```sh
sh tools/pixel-rays/run.sh "$ALADIN_LITE" "$REPEAT" "$REPEAT/recording.json"
node tools/pixel-rays/replay.mjs "$REPEAT/recording.json" > "$REPEAT/timings.json"
```

Compare the two recordings before updating the page’s
[first run](../../checks/pixel-rays/recording.json) and
[repeat](../../checks/pixel-rays/timings.json). The page uses both files.
The timing arrays follow the same order as the crops (original, rim mesh,
per pixel). Raw values are milliseconds per draw.

The two inputs are
[the original](https://github.com/cds-astro/aladin-lite/commit/7cf8b0f0d31903c5328c44121fef901f45b1f234)
and [a mesh with a sampled rim](https://github.com/cdeil/aladin-lite/commit/f3bd15af3b9a34f9c5f83b66dc612e8918c1bd6b).
The third build starts from the original. Apply
[order-zero.patch](order-zero.patch) and [pixel-rays.patch](pixel-rays.patch).
They are independent local proposals. The first keeps an exact face edge on
the selected HEALPix base face and defines longitude at a pole. The second
uses analytic inverse projections in all six 2D HiPS fragment shaders.
Only the second change affects the direction measurements before texture
lookup. Viewer images and draw times use both changes.

## Inspect

`viewer.mjs` uses the existing capture tools and WebKit at 1600 × 950 CSS
pixels, device scale 2. The main crops are 96 × 96 device pixels, or
48 × 48 in MER. The page shows equal magnification within each trio.
The brackets surround the expected centre from world2pix. Centroids use
the entire original crop, weighting red in excess of the larger of green
and blue above a threshold of four. The bright pixel counts use red
excess ≥128 on a 0–255 scale. AIT also has a 36° rotated view with
162° field of view and the centre offset from the source.

`measure.mjs` replays the [recorded meshes](../../public/checks/projection-mesh/captures/manifest.json)
with their original vertex shader. For the third build it draws the single
screen triangle. The diagnostic fragment emits the direction just before
the HEALPix lookup to an RGBA32F attachment. At each pixel centre, compare
the normalized ray to the [double-precision inverse](../../checks/hips-rim/engine.ts)
via the chord length. Report direction RMS and peak in degrees over each
method’s covered valid pixels. Missing valid pixels and extra pixels outside
the analytic domain have separate counts. Each sample has equal screen
weight. These are measurements on particular grids rather than bounds on
all possible directions.

The radial profile uses 50 equal bands in normalized clip space, with 640
columns and 320 rows for AIT and MOL or 640 rows otherwise. The table covers
every pixel centre at five times both dimensions. The circular projection
radius is the Euclidean norm before display stretch. MER, TAN and STG use
the larger absolute normalized coordinate. The centre has radius below 0.5
and the rim starts at 0.94. The finite-difference orientation diagnostic
counts a positive scalar triple product over a sample and its right and
upper neighbours only when the corresponding analytic product is negative,
using a 1e−10 margin on both. Near a pole even the exact inverse can reverse
such a finite triangle.

`record.mjs` keeps the compact record, crops and raw timings. Vertex and
index bytes measure logical geometry only. WebKit repeats the same bound
draw with the original shader, uniforms and textures, reading one pixel
back after every draw. At each size, 3200 × 1900 and 640 × 380, each of
the six orders of the three variants contributes two warm-up batches and
three measured batches of 16 draws each. Values are wall milliseconds per
draw, including synchronization. The page reports median and quartiles
in microseconds. The timer, readback and machine load can dominate small
differences. Reading a central pixel can leave unrelated GPU work
outstanding. The measurement excludes loading, navigation and compositing.

Two builds on the same Apple M5 Pro reproduced every crop and all direction
metrics. At 3200 × 1900 the AIT draw medians changed from 531 / 594 / 500
to 438 / 500 / 688 µs. The apparent order reversed. The middle half of
the 18 batch means uses linear interpolation at the 25th and 75th percentiles.
The 62.5 µs increments in the batch means reflect timer granularity.
Machine load and power state were uncontrolled. Avoid inferring a speed
ranking or application frame rate. The [render cost study](../bench/METHOD.md)
uses a different protocol.

Optional controls in the same scratch after the main run use
`node "$TOOLS/measure.mjs" chromium points` for polar rings,
`node "$TOOLS/measure.mjs" chromium grid` for a rotated non-square viewport,
and `node "$TOOLS/measure.mjs" chromium channels` for all six shader variants.
Set `TOOLS` to this directory, export `R` as the repository root, `I` as
the scratch path and `PW` as `$R/node_modules/playwright-core/index.mjs`.
The engine argument can also be `webkit`.

## Adjacent-pixel orientation

In the recording, `fold` is the count of adjacent-pixel disagreements
defined above. The [indexed triangle check](../../checks/projection-mesh/method.md)
uses only the three vertices of a single triangle. To distinguish these
cases after the main run, set the same environment variables as for the
optional controls and run the following in scratch.

```sh
node "$TOOLS/measure.mjs" chromium orientation MOL,ZEA
```

[The diagnostic](orientation.mjs) expands the recorded rim mesh in index
order and writes a flat triangle identifier alongside each rendered ray.
Neither mesh had a reversed indexed triangle. All 12 MOL disagreements
crossed triangle edges. Of the 5,316 ZEA disagreements, 4,310 spanned
two triangles, 1,001 spanned three and five were inside one.

For the last five, the diagnostic interpolates the uploaded 32-bit
vertices at the same pixel centres with double-precision barycentric
weights. All weights were positive. All five scalar triple products
had the expected negative sign but were close to zero. At lower-left
pixel (323, 635), for instance, the inverse gave −2.28 × 10⁻⁶, the
interpolated mesh −1.14 × 10⁻¹⁰ and the rendered rays +1.04 × 10⁻¹⁰.
This illustrates sensitivity to rendering precision. These counts can
depend on the device and cannot identify a specific driver operation.

## Source notices

The two patches modify Aladin Lite by Thomas Boch, Matthieu Baumann
and contributors. The source packages have separate licence declarations.

- The [top-level package](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/package.json#L7-L8)
  declares LGPL-3.0-or-later. The
  [JavaScript source](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/js/Aladin.js#L1-L5)
  carries the notice “Copyright 2013 - UDS/CNRS”.
  [LGPL version 3](LICENSE) and [GPL version 3](COPYING) accompany the patches.
- The [Rust package under src/core](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/core/Cargo.toml#L1-L8)
  declares [BSD-3-Clause](https://spdx.org/licenses/BSD-3-Clause.html).
  The Rust changes in `pixel-rays.patch` belong to this package.
  `order-zero.patch` touches only a GLSL shader and a browser test.

Changes in this experiment add the order-zero face handling, inverse
projection paths and tests. Keep upstream source notices with the code.
No prebuilt Aladin Lite binary or scientific survey is included.
