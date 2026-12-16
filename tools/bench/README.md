# Rendering cost

[Open the comparison](https://cdeil.github.io/aladin-lite-checks/checks/render-cost/)
or read the [method](METHOD.md). The benchmark uses mesh buffers from the
public AIT checks plus generated HEALPix ramps. All timings are offscreen.
The benchmark does not load the viewer, fetch sky tiles or measure display FPS.

## Inspect without a GPU

The page reads two small numeric files.

* [Timing and accuracy](../../public/checks/render-cost/timing.json) contains
  matched session medians in µs per frame for wall and GPU times. The
  separate sync field is in µs per read. Array index matches the same seed
  across both APIs and the workload variants of a given batch size and chip.
  The precision fields are degrees before display conversion to arcminutes.
* [Board energy](../../public/checks/render-cost/energy.json) retains all 64
  intervals as millijoule deltas, elapsed milliseconds and sampled watts.
  See the [separate Linux protocol](energy/README.md) for limitations and
  reproduction. No board energy was measured on the M5 Pro.

The page takes the median and linearly interpolated quartiles across session
medians. It divides paired values before taking the median ratio. Ratios
below one favor the numerator. The median of ratios can differ from the
ratio of medians. A timer median of zero prevents reporting that ratio.
See [calculation code](../../checks/render-cost/model.ts) and run
`bun test checks/render-cost` after installing the locked dependencies.

## Collect a fresh timing dataset

Use Node.js 26 and Playwright Core 1.65.2. The recorded browser was
Chromium 159.0.8154.6. Use a quiet host with working hardware graphics,
a normal browser sandbox and room for up to 469 MiB of output textures,
48 MiB of inputs plus driver and browser allocations. Never run these
scripts from a public server. The harness binds a temporary loopback port.

Run the following from the repository root on **each** machine. Choose a
fresh directory for every replication. The runner reserves one file per job
and refuses to mix interrupted sessions. Optional `smoke` and `trial` jobs
are described in [METHOD.md](METHOD.md).

```sh
bun install --frozen-lockfile
node_modules/.bin/playwright install chromium
runs="$HOME/data/aladin-lite-checks/tasks/bench-results"
node tools/bench/run.mjs quality "$runs/nearest"
node tools/bench/quality.mjs "$runs/nearest"
node tools/bench/run.mjs quality "$runs/aligned" chromium both nearest aligned
node tools/bench/fusion-quality.mjs "$runs/aligned"
node tools/bench/run.mjs timing "$runs/nearest"
node tools/bench/run.mjs timing "$runs/linear" chromium both linear
node tools/bench/run.mjs timing "$runs/aligned" chromium both nearest aligned
```

On the **RTX only**, also collect the 24-frame controls.

```sh
node tools/bench/run.mjs depth "$runs/nearest"
node tools/bench/run.mjs depth "$runs/aligned" chromium both nearest aligned
```

To print one report, run `node tools/bench/summarize.mjs "$runs/aligned"`.
Append `depth` for the larger batch. The diagnostic direction and image
buffers are temporary. Keep the generated JSON from each host in its own
directory tree. The following example assumes the two trees are available
under `$results/m5` and `$results/rtx`. Compare the generated files before
replacing the public data. A fresh timing run will vary.

```sh
node tools/bench/export.mjs "$results/m5" "$results/rtx" > "$results/timing.json"
node tools/bench/preview.mjs > "$results/sky.png"
```

The exporter checks the matched seeds, dimensions, hardware, sample counts
and hardware path. It writes only the values needed for the page. The preview
uses the CPU Hammer inverse, order-zero diamond lookup and nearest sampling
to plot the four synthetic maps and their equal-weight mean. It is an
illustration of the inputs, separate from the measured images.
