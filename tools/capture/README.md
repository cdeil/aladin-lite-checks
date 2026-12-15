# Reproduce the HiPS rim and projection mesh captures

The two builds come from public Aladin Lite source. The upstream baseline is
[7cf8b0f0](https://github.com/cds-astro/aladin-lite/commit/7cf8b0f0d31903c5328c44121fef901f45b1f234),
and the candidate is
[25642c0c](https://github.com/cdeil/aladin-lite/commit/25642c0cca0e20561df994888c55955b0188ca2c).
The build archives these revisions without changing branches and resolves Rust dependencies from their
committed lockfiles. All three local Cargo packages are rebuilt between variants, since
different archives can share package versions. The script builds each revision's WebGL2 WASM,
runs wasm-bindgen, and bundles its JavaScript
and WASM together in scratch. The site distributes only generated captures.

Use Bun 1.4.5, Node.js 26, Python 3, Rust 1.99.1 with the wasm32 target, and wasm-bindgen CLI
0.2.92 on your PATH. The included snapshot was taken with WebKit 27.2 on little-endian macOS arm64.
All source and package fetches precede browser capture.

```sh
bun install --frozen-lockfile
node node_modules/playwright-core/cli.js install webkit
rustup toolchain install 1.99.1 --target wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.92 --locked

aladin_sources=/path/to/local/aladin-lite
scratch=/path/to/scratch/aladin-rim
git clone https://github.com/cds-astro/aladin-lite.git "$aladin_sources"
git -C "$aladin_sources" fetch https://github.com/cds-astro/aladin-lite.git 7cf8b0f0d31903c5328c44121fef901f45b1f234
git -C "$aladin_sources" fetch https://github.com/cdeil/aladin-lite.git 25642c0cca0e20561df994888c55955b0188ca2c
sh tools/capture/run.sh "$aladin_sources" "$scratch"
```

The optional third argument overrides `public/checks/hips-rim/captures`. Use a scratch directory
outside the repository for the source trees, Cargo target, bundles, and generated HiPS. To rerun just
the viewer with an existing build and synthetic HiPS, use
`node tools/capture/capture.mjs "$scratch" /path/to/captures`. The browser request filter permits
loopback and in-memory resources.

## How the evidence is recorded

- Each projection directory contains the two raw little-endian vertex uploads (`*.f32`) and their
  identical raw little-endian triangle index upload (`indices.u16`). A vertex is five consecutive
  Float32 values `x y X Y Z`, with two clip-space coordinates followed by a three-component sky
  direction. Each triangle has three Uint16 indices. Capture identifies the ray-tracing vertex array
  by both attribute layouts and requires an indexed draw using that array before reading each result.
  The replay checks every index and verifies that the two clip coordinates of each vertex match
  byte-for-byte across builds. It also checks that all six non-AIT meshes are byte-identical.
- The spot fixture evaluates analytic red Gaussians at nested HEALPix pixel centers, with independent
  64×64 HiPS tiles. The synthetic sources are specified in normalized Hammer–Aitoff clip coordinates
  in `fixture.py`. This is a compact rendering test with no astronomical survey data. [HEALPix Primer](https://healpix.sourceforge.io/pdf/intro.pdf) · [IVOA HiPS recommendation](https://www.ivoa.net/documents/HiPS/)
- Each pair is an unlabelled 96×96 crop in device pixels taken without resizing from the 1600×950
  CSS-pixel viewport at device pixel ratio 2. Both builds use the same subpixel source center and crop
  origin. The manifest's `center` is the projected source position in crop device pixels, measured from
  the top left. The manifest's `x` and `y` are normalized AIT coordinates with `+x` to the right and
  `+y` north. `longitude` and `latitude` are ICRS degrees.
- Pixel metrics weight each device pixel by red excess over its stronger green or blue channel,
  accepting weights above 4 on the 8-bit scale. `halfMaximumPixels` counts weights at least 128.
  The paired control crop is pixel-identical. In both polar crops, the rendered blob's centroid
  moves farther from its ideal position. The centroid measures the whole rendered blob. At the north
  polar source center the interpolated ray improves (0.685° to 0.365°), while at the south polar source
  center it worsens (0.692° to 1.739°). The northeast rim crop changes visibly with the center-ray
  error at 0.026° in both builds. The fixture does not establish a general photometric or
  astrometric error bound.

## Polar-cap ray errors

```sh
bun checks/hips-rim/caps.ts
bun checks/hips-rim/caps.ts 3200
```

The CLI uses the analytic AIT inverse to select centers at |ideal latitude| ≥85°. RMS is in degrees
and uses covered centers only. “Worse” counts covered centers with strictly greater ray error after
the change. These are uniform samples of clip space at each resolution.

| AIT grid | Cap | Domain centers | Covered | Worse | RMS before | RMS after |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 640 × 320 | North | 312 | 312 | 109 | 0.986° | 0.624° |
| 640 × 320 | South | 312 | 312 | 129 | 0.978° | 0.708° |
| 3200 × 1600 | North | 7,666 | 7,656 | 2,763 | 0.950° | 0.630° |
| 3200 × 1600 | South | 7,666 | 7,656 | 3,315 | 0.943° | 0.715° |

## Compare all seven projections

Use the same toolchain and source clone as above. Fetch the full mesh candidate as well.
The first two revisions measure the baseline and the earlier AIT adjustment in the same run.

```sh
git -C "$aladin_sources" fetch https://github.com/cdeil/aladin-lite.git f3bd15af3b9a34f9c5f83b66dc612e8918c1bd6b
sh tools/capture/projection-mesh.sh "$aladin_sources" "$scratch"
```

An optional third argument writes the captures elsewhere. For a repeat with the same builds
and fixtures run `node tools/capture/projection-mesh.mjs "$scratch" /path/to/captures`.
Paths in this check's manifest are relative to `public/checks/projection-mesh/captures`.
Identical buffers and AIT crops reference the earlier check. All three builds run in WebKit.
The capture checks buffer layout, finite components, index bounds, a matching textured draw,
and identical TAN and STG meshes and crops. Each variant has independent vertex and index
paths. Payload is the number of submitted vertex and triangle index bytes, excluding
textures, JavaScript and WASM memory, driver overhead and transient copies.

The extra synthetic fields use the inverse projection at each specified point. We check the
viewer's projection against each intended location to within 0.01 device pixel. The MER seam
spot has a 48×48 crop to fit the image edge. All other crops are 96×96. No included
above-threshold red pixel may touch a crop boundary. A compact, faint patch can still have
a small centroid error even if most of the signal is missing. Compare the crops and red
excess at the same time.

### Measuring cost

The manifest records browser version, CPU model, viewport and batch sizes. The three
versions run in each of the six possible orders. `timing.json` contains individual batch
means in milliseconds. Summary values are the median and the medians of the lower and
upper halves of the sorted batch means.

* **Switch.** Fresh pages run without WebGL hooks. Each timed interval covers only
  `viewer.setProjection(target)`, including synchronous work such as mesh generation and
  upload submission. Before each call we reset zoom to 1 from STG, using TAN for the STG
  target. These setup calls and subsequent animation frames are outside the measured
  interval. We discard three warm-up batches and keep 24 batches of 32 calls per version.
* **Draw and sample.** At zoom factor 1 we repeat one observed HiPS indexed draw with the
  same VAO, program, uniforms, textures and framebuffer. We read one central RGBA pixel
  before starting each timer and immediately after every draw. Each of six rounds discards
  two warm-up batches and keeps three batches of 16 draw and readback pairs. This measures
  submission and readback together. A sample can leave unrelated GPU tiles unfinished.
  These numbers do not estimate frame rate, interaction latency or GPU-only time.
* **Precision.** `clockTickMs` is the minimum positive interval observed in a brief
  `performance.now()` loop. Fractional milliseconds arise from averaging quantized
  readings. Use the spread and the unchanged TAN and STG controls to judge variability.
  Repeat on the devices of interest before interpreting a small difference.

## Dependencies and provenance

Aladin Lite's browser package is LGPL-3.0-or-later, and the Rust core package declares BSD-3-Clause.
Consult the source revisions for individual notices. No Aladin Lite viewer code or compiled bundle is
distributed with these captures. [Aladin Lite package manifest](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/package.json) · [Rust core manifest](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/core/Cargo.toml)

The JavaScript dependencies resolve through this repository's Bun lockfile. The capture uses
`@voidzero-dev/vite-plus-core` 8.4.2000 (MIT), `playwright-core` 1.65.2 (Apache-2.0), and
`pngjs` 7.0.0 (MIT). wasm-bindgen CLI 0.2.92 is MIT or Apache-2.0. Package distributions retain their
own license and notice files.
