# Measuring a change of projection mesh

[Explore the comparison](https://cdeil.github.io/aladin-lite-checks/checks/projection-mesh/) or
[jump to the pole tests](https://cdeil.github.io/aladin-lite-checks/checks/projection-mesh/#poles).
The [recording](../../public/checks/projection-mesh/captures/manifest.json) identifies the builds,
browser, vertex and index data, matched crops and timing protocol. All sources are synthetic.

The wide-field HiPS ray tracer interpolates viewing directions across a screen mesh.
[Aladin Lite #247](https://github.com/cds-astro/aladin-lite/issues/247) concerns tile subdivision.
[#426](https://github.com/cds-astro/aladin-lite/pull/426) addresses interior sampling.
Here the question is how the ray tracer represents the boundary and the poles.

## Two meshes at the same coordinate

The [projection definitions](../hips-rim/method.md#analytic-inverse) and angular separation
are the same as in the earlier AIT-only experiment. For each clip coordinate, locate the
containing triangle separately in each mesh. Interpolate the three stored directions
using planar barycentric weights and normalize. Compare this ray to the analytic inverse.
The map's difference layer shows the error with the proposed mesh minus the original error.
A positive difference means worse accuracy. A reversal is a triangle whose local
orientation is flipped relative to the analytic mapping.

Each grid is 640 samples wide and uses pixel centers. AIT and MOL are 320 samples tall.
The other five grids are square. RMS, sampled peaks and improved or worse counts use
**the intersection of both meshes inside the analytic domain**. These are screen samples.
They give neither a bound on all possible rays nor uniform sampling of solid angle.
The original AIT-only table uses the intersection for that pair, so the baseline value
can change slightly when comparing a different pair.

For AIT, MOL, SIN and ZEA the panel compares the central disc (`r < 0.5`) and outer rim
(`0.94 ≤ r ≤ 1`) separately. Here `r = hypot(x, y)` uses normalized clip coordinates
before the display stretch. SIN and ZEA have slightly higher central RMS even though
the errors at the rim and the RMS over all common samples fall.

The coverage layer also records which valid positions are hit by only one mesh, or
missed by both. The unwrapped band samples the outer 6% of the projected radius
on a separate 1440 × 70 grid. Coverage mode magnifies the outer 0.05% instead, because
the first sample on the 6% band already lies inside both polygons. Its top row is
closest to the mathematical boundary. The gained and lost counts refer to the full
map. Use the inspection links to locate a sample of each kind.
The error maps share a scale between builds for each projection. The color saturates
at the marked limit. Selecting a point evaluates that position directly.

The paired WebKit screenshots use the same synthetic HiPS input and matched crops.
The centroid uses red excess across the crop. A missing or faint source can leave
a misleadingly small centroid offset. Inspect its brightness as well. The ideal
and local simulated sources below the maps use mesh directions alone. They omit
HiPS pixelization, texture filtering, display transfer and browser compositing.

## Polar coverage and geometric gaps

The ordinary caps aggregate grid centers at absolute latitude ≥85°. The additional
sweep places 180 rays at each latitude and in each hemisphere. Longitudes run from
−179° to +179° in 2° steps. [Forward projection](poles.ts) uses Hammer's equations
for AIT and bisection of `2θ + sin(2θ) = π sin(latitude)` for MOL. Each table lists
the number covered in each build and how many entered the paired RMS. A sparse
intersection at extreme latitudes can lower RMS simply by excluding hard cases.

The AIT and MOL rim is inscribed in a unit disc before scaling to a 2:1 ellipse.
The proposed 112-strip mesh uses half steps at both tips. Its largest rim angle is
π/111. At 3200 × 1600 the theoretical chord shortfall is at most
`1600 × (1 − cos(π/(2 × 111))) ≈ 0.1602` device pixels before float rounding.
For the actual value, [the measurement](chords.ts) cancels shared triangle edges,
then checks the 224 remaining chords in the uploaded float32 geometry. For each
unit normal `(nx, ny)` subtract the center-to-line distance from the parallel
ellipse tangent distance `hypot(1600 nx, 800 ny)`. The page reports the largest gap.
This measures the screen outline only. Angular errors and source centroid shifts can be much larger.

## Accuracy and cost

[Compare the builds](https://cdeil.github.io/aladin-lite-checks/#cost) or inspect the
[measurement protocol](../../tools/capture/README.md#measuring-cost).
Buffer sizes count the vertex and index data submitted for one mesh. A vertex occupies
20 bytes and a triangle uses three unsigned 16-bit indices. Sharing vertices can reduce
the upload even when the number of triangles increases. Texture storage, driver
allocations and transient copies are outside this calculation.

Switch timing includes synchronous projection changes and upload submission.
Draw timing replays one indexed HiPS draw and reads one pixel after each call.
That read can leave unrelated GPU work outstanding. The table shows medians and the
middle half of batch means in milliseconds per operation. Compare the spread and
unchanged TAN and STG controls before interpreting small timing differences.
Neither timing measures application frame rate.

## Per-pixel alternative

[Compare the rim mesh with a per-pixel inverse](https://cdeil.github.io/aladin-lite-checks/checks/pixel-rays/#polar-south).
That check reads directions back from WebGL2 and measures each method over its
own covered pixels. Its adjacent-pixel orientation test can cross triangle
boundaries. Here we count reversals of indexed triangles. The two diagnostics
can disagree even when they use the same mesh.

## Reproduce

After [recording the inputs](../../tools/capture/README.md#compare-all-seven-projections),
regenerate the compact table from the uploaded geometry and run its regression tests.

```sh
bun checks/projection-mesh/measure.ts 640 > public/checks/projection-mesh/measurements.json
bun run test
```

For a denser grid, use `bun checks/projection-mesh/measure.ts 3200`. The pole sweep
uses the same fixed sky positions at any grid width.
