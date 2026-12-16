# A matched AIT rendering experiment

The browser runs the same all-sky projection, order-zero HEALPix lookup, synthetic
texture sampling and compositing with WebGL2 and WebGPU. This isolates a rendering
kernel. It excludes the app, network, tile cache, WASM, image decoding, uploads during
navigation, display transfer functions, browser presentation and display refresh.
The timing check measures elapsed time and logical allocation sizes. It cannot establish
a viewer frame rate, total driver memory or energy consumption. See the [separate
board experiment](energy/README.md) for cumulative energy readings.

## Reproduce

Use Node.js 26 and Playwright 1.65.2 with its full Chromium channel on a
quiet machine with hardware graphics. Run from a checkout of
[Aladin Lite Checks](https://github.com/cdeil/aladin-lite-checks) with both
capture sets at [460d6c71](https://github.com/cdeil/aladin-lite-checks/tree/460d6c71e3902ce67c59d59587d8ec2c2d1823a3/public/checks).
The commands assume that the modules are under `tools/bench`.
Each job reserves a new JSON file before any browser starts. Pick a fresh
directory for each condition or repeat, including after interrupted runs.

```sh
bun install --frozen-lockfile
node_modules/.bin/playwright install chromium
runs="$HOME/data/aladin-lite-checks/tasks/bench-results"
out="$runs/nearest"
node tools/bench/run.mjs quality "$out"
node tools/bench/quality.mjs "$out"
node tools/bench/run.mjs timing "$out"
node tools/bench/summarize.mjs "$out"
```

Append `chromium both linear` to both `run.mjs` commands and choose a new output
directory to repeat with linear filtering. A `smoke` job tests both backends
quickly, and `trial` tests both sizes in one shorter pair. To run these scripts
outside the checkout, set `AIT_CHECKS` to its root and `PW` to the absolute path
to its `node_modules/playwright-core/index.mjs`.

### Additional controls

```sh
node tools/bench/run.mjs depth "$out"
node tools/bench/summarize.mjs "$out" depth

aligned="$runs/aligned"
node tools/bench/run.mjs quality "$aligned" chromium both nearest aligned
node tools/bench/fusion-quality.mjs "$aligned"
node tools/bench/run.mjs timing "$aligned" chromium both nearest aligned
node tools/bench/summarize.mjs "$aligned"
node tools/bench/run.mjs depth "$aligned" chromium both nearest aligned
node tools/bench/summarize.mjs "$aligned" depth
```

The depth control uses 24 separate output targets at 3200 × 1600, 491,520,000
logical bytes. This spreads the one readback over a larger workload. It uses
four balanced pairs, six conditioning batches per algorithm, two warm-up rounds,
seven wall rounds and five timestamp rounds.

The aligned control compares four ordinary draws against a fused draw. Both
cases use the same camera for all four layers and distinct gradient amplitudes
in each array. Only this test assumes four opaque, co-registered arrays of
identical resolution. With opacities 1, 1/2, 1/3 and 1/4, source-over blending
yields the arithmetic mean. A single shader computes one address and samples
all four arrays there, rounding once at the end. The control checks the resulting
colour and mask against the normal four-draw path. Different registrations,
masking or blend modes need their own treatment.

The runner serves only the test modules and mesh buffers on a temporary loopback
origin. It launches a fresh headless, sandboxed browser per API with no on-screen
canvas. `--enable-gpu` requests GPU use. On Linux the runner additionally requests
ANGLE Vulkan and enables the Vulkan feature for WebGPU. These Linux launch options
make this a comparison of explicitly enabled hardware paths. A machine's default
browser can select a different path or lack WebGPU. Verify the adapter, driver
and browser in the generated report. Detected software renderers are rejected.
Linux may need a second adapter request, recorded in `info.attempt`.

## Workload

These manifests identify the AIT captures used for both APIs.

- [Base](../../public/checks/hips-rim/captures/manifest.json), before, 7cf8b0f0. 13,844
  vertices and 6,668 triangles occupy 316,888 bytes.
- [Shared](../../public/checks/projection-mesh/captures/manifest.json), after, f3bd15af.
  7,217 vertices and 14,208 triangles occupy 229,588 bytes.

Each vertex stores two clip coordinates and a three-component direction, all f32.
Indices are u16. Both APIs rotate directions in the vertex shader and normalize
the interpolated ray in the fragment shader. The third path uses one full-screen
triangle, 66 logical bytes, and computes the inverse Hammer projection in each
fragment. Only this alternative is specific to AIT. For normalized clip coordinates
`(x,y)` let `h = 1 - x² - y²`, `s = √(1+h)`, `k = xs`, `c = hypot(h,k)`.
Discard negative h. The longitude is `-2 atan2(k,h)` and the latitude is `asin(ys)`.
The shader uses the equivalent direction `(-2hk/c, ys, (h²-k²)/c)`, with a tiny
divisor guard at the exact pole.

The texture arrays contain twelve synthetic 512² RGBA8 faces apiece. Red identifies
the HEALPix face, green and blue encode local image coordinates. The lookup converts
a rotated direction to longitude in quadrant units and uses the equatorial or polar
HEALPix formula at order zero. The primary check uses nearest filtering and an
explicit level zero. Aladin Lite specifies [NEAREST_MIPMAP_NEAREST for minification and NEAREST for magnification](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/core/src/renderable/hips/d2/buffer.rs#L60-L69)
and [allocates a single level](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/core/al-core/src/texture/array.rs#L43-L50).
The experiment omits texture-slot indirection and per-channel adjustment.
Both APIs use a single-sample, transparent RGBA8 render target and ordinary source-over
blending. The camera pans 0.011 rad per frame. In the independent four-layer workload each layer
has its own orientation and opacity 1/(k+1), counting k from zero.

Four input arrays stay resident throughout each session, 12 MiB each. Six distinct
output images retain every frame in a batch, 19,660,800 bytes at 1280 × 640 or
122,880,000 bytes at 3200 × 1600. A 24-entry camera buffer uses the API's reported
alignment. One camera occupies 80 logical bytes before padding. All geometry is
resident for the experiment. Output storage, sample count and face sizes match.
The WebGPU path adds a small mapping buffer and optional timestamp resolver.
No claim about driver allocations follows from these logical sizes.

## Timing

Use six paired sessions, alternating which API starts in a balanced sequence
(GL, GPU, GPU, GL, GL, GPU). Width order alternates by pair. Each resolution starts
with a six-frame pan whose centre samples are read back separately to check all
six stores. A conditioning loop draws 24 four-layer batches per algorithm. Each
measurement round shuffles the cases, paired by seed and camera on both APIs.
The seeded schedule reproduces the original trials. It balances API order,
but some workloads appear last more often than others. Do not interpret
small differences as a stable ranking.

- Wall series, three warm-up rounds and eleven retained rounds. Each sample spans
  one camera upload, six frames and one synchronizing centre-pixel read from the
  last target. GL uses readPixels, WebGPU copies into a buffer and awaits mapAsync.
  No GPU timing queries run during this series. The command recording figure covers
  JS submission through the last draw or command-buffer submit, before the blocking
  read or map. The two submission models differ, so treat this as host-side elapsed
  time, including possible backpressure.
- GPU series, another three warm-up rounds and seven retained rounds. WebGL2 uses
  EXT_disjoint_timer_query_webgl2 around the draw batch and rejects disjoint results.
  WebGPU uses timestamp-query from first-pass start to last-pass end. Timestamp
  precision and the treatment of pass boundaries can differ. The timed interval
  excludes the final readback. Quantized or zero values near the timer floor need
  caution. A zero session median suppresses the paired fusion timer ratio.
  Use wall time for the primary comparison. In these recordings WebGPU timestamps
  advanced in 65.536 µs steps per batch. Do not rank small timer differences.
- A six-frame clear-only case measures render pass and synchronization overhead.
  The sync-only case reads one pixel with no intervening render. Neither control
  is subtracted. Report each draw or clear sample per frame by dividing the elapsed
  batch time by six. Report sync-only per read. Within each session take the median.
  Report the median and linearly interpolated quartiles across the six session
  medians (four for the depth control). Compute ratios within each paired session first. Ratios below one
  favor the numerator.

## Accuracy

A separate 1280 × 640 run reads back an RGBA32F diagnostic direction image and both RGBA8
layer counts. For every pixel centre, the CPU independently recovers latitude and
longitude in double precision and evaluates angular separation by chord length.
The domain is the unit disc. Report missing and excess coverage separately. Screen
RMS and percentiles use valid, covered pixels of each individual renderer. The
centre has radius less than 0.5, the rim at least 0.94, and the polar caps have
absolute analytic latitude at least 85°. Sampled peaks do not bound all directions.

To isolate the texture step, project the measured ray onto the interrupted HPX
plane in double precision, search the twelve face diamonds, then reconstruct
the synthetic colours with independent filtering and alpha compositing. Report
RGB differences in 8-bit levels, taking the maximum over channels per pixel.
Separate differences over two levels within 0.001 of a face edge in local UV
from larger differences elsewhere. This classification flags candidate face
switches and does not prove a particular cause. Compare the two APIs directly
on jointly covered pixels and report mismatched coverage separately. The raw
images are temporary and can be removed after the JSON summaries are saved.
