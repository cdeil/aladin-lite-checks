# Measuring HiPS ray interpolation

The [capture manifest](../../public/checks/hips-rim/captures/manifest.json) identifies the
Aladin Lite revisions and the browser. Each projection has two little-endian
vertex buffers with five 32-bit floats per record, `[x, y, X, Y, Z]`, and a common
unsigned 16-bit index buffer. The first pair is the screen mesh position in
Aladin's normalized clip coordinates. The last three components are the stored sky
direction before camera rotation. This check requires identical clip vertices in
both captures and uses the same triangle and sample position for each comparison.

## Analytic inverse

The reference is the analytic inverse projection at the sample's clip coordinate.
The mapping from clip coordinates to planar projection coordinates comes from
[Aladin Lite's projection wrapper](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/core/src/math/projection/mod.rs#L692-L728)
and the [mapproj 0.3.0 projection definitions](https://docs.rs/crate/mapproj/0.3.0/source/src/).
The displayed square or ellipse follows the same wrapper's
[domain and aspect conventions](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/core/src/math/projection/mod.rs#L299-L333).
The coordinates expose the unrotated projection frame. For longitude λ and
latitude φ, the Aladin unit ray is `(−cosφ sinλ, sinφ, cosφ cosλ)`.

| Projection | Plane coordinates from clip x, y | Sample domain | Display aspect |
| --- | --- | --- | --- |
| TAN, gnomonic | (πx, πy) | Square | 1:1 |
| STG, stereographic | (πx, πy) | Square | 1:1 |
| MER, Mercator | (πx, πy) | Square | 1:1 |
| SIN, orthographic | (x, y) | Unit disc | 1:1 |
| ZEA, zenithal equal-area | (2x, 2y) | Unit disc | 1:1 |
| AIT, Hammer–Aitoff | (2√2 x, √2 y) | Unit disc | 2:1 |
| MOL, Mollweide | (2√2 x, √2 y) | Unit disc | 2:1 |

TAN and STG have unbounded native planes. Aladin's mesh uses the finite
window in the table. MER uses the same window and reaches approximately
±85.05° latitude. The analytic value at the right MER seam is its interior
limit, on the same meridian as the left edge. The native inverse excludes the
right endpoint, so its vertex retry can move the ray inwards.

For AIT let `r² = x² + y²` and `s = √(2 − r²)`. Then
`λ = 2 atan2(x s, 1 − r²)` and `sinφ = ys`. Computing
`cosφ = hypot(1 − r², xs)` preserves precision near the poles. For MOL,
let `θ = asin(y)`. Then `λ = πx / cosθ` and
`sinφ = (2θ + sin(2θ)) / π`. At the poles, longitude is immaterial.
The implementation evaluates the small complement of `|sinφ|` close to
a pole to avoid cancellation.

## Interpolation and reversals

The [vertex shader](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/glsl/webgl2/hips/raytracer/raytracer.vert)
rotates the sky directions and uses a constant homogeneous coordinate of one.
The [HiPS fragment shader](https://github.com/cds-astro/aladin-lite/blob/7cf8b0f0d31903c5328c44121fef901f45b1f234/src/glsl/webgl2/hips/raytracer/rgba.frag)
normalizes the interpolated direction. A rotation commutes with interpolation
and preserves angular distances. The engine therefore interpolates and
normalizes the captured rays in the unrotated frame, then obtains the angle
from the chord length between the interpolated and analytic unit rays.
The CPU calculation uses double precision after decoding the captured floats.

The reversal view marks a screen triangle if
`−det(ray₀, ray₁, ray₂) / (4 × clip_cross) < −1e−9`. Here `clip_cross` is the
signed two-dimensional cross product of the triangle's two clip-space edges.
This sign measures whether the interpolated sky directions reverse local
orientation relative to the analytic projection. The factor of four sets the
scale of the ratio without changing its sign. Triangles with
`|clip_cross| ≤ 1e−10` are too small for this diagnostic. The cutoff also avoids
counting extremely small negative ratios near singularities. The whole-mesh
count examines every nondegenerate indexed triangle. A local count includes
only distinct triangles represented by covered raster centers. Thin triangles
can appear in the whole-mesh count and fall between pixel centers.

## Maps, sampling and limits

Both error maps use the same zero-to-maximum angular scale. Bright colors at
the limit include saturated values. Difference is after minus before, with
cool colors for decreases and warm colors for increases. Transparent pixels
are outside the analytic domain, outside the mesh, or have no defined
interpolated ray. The exact point lookup evaluates its supplied coordinates
independently of raster size. Zoom evaluates a new subrectangle at its own
pixel centers. The Gaussian preview samples one spherical brightness function
at the analytic, baseline and updated sky directions. Its width is angular
standard deviation. It illustrates interpolation geometry with a synthetic
source and omits the survey texture, HEALPix sampling, tiles and PSF.

The unwrapped rim view covers the outer annulus of SIN, ZEA, AIT and MOL.
The displayed stripe starts at the right edge of the disc and runs clockwise,
with the bottom of the disc at 25% of the stripe width, the left edge at 50%
and the top at 75%. The underlying raster starts at the top of the disc, and
the interface shifts its origin for display. Radius runs from one at the top
of the stripe to 0.94 at the bottom. The default grid is 1,440 × 70. This view
reuses the map colors. Its uniform azimuth and radial steps give a different
sample distribution from the main map.

The error statistics give equal weight to pixel centers in clip space. The
resulting RMS, percentiles and maxima can vary with sample density and with
the zoom. This diagnostic isolates geometry, with GPU arithmetic, rendering,
texture filtering and survey astrometry outside its scope. Projection
singularities can produce large gradients. Normalizing the interpolated ray
does not remove local polar error, even with directions sampled at the
correct vertex positions.

## Reference measurements

The grid is 640 samples wide and uses the projection's display aspect. Coverage
counts centers found in the mesh out of all centers in the analytic domain.
Reversals count the whole mesh. Arrows mark before and after values. A single
value means both captures give the same result.

| Projection | Covered / domain centers | Reversals | RMS (°) | Peak (°) |
| --- | ---: | ---: | ---: | ---: |
| TAN | 409,600 / 409,600 | 0 | 0.0149 | 0.0885 |
| STG | 409,600 / 409,600 | 0 | 0.0139 | 0.0446 |
| MER | 409,600 / 409,600 | 0 | 0.0790 | 1.710 |
| SIN | 321,632 / 321,696 | 119 | 0.455 | 6.943 |
| ZEA | 321,632 / 321,696 | 131 | 0.913 | 13.884 |
| AIT | 160,816 / 160,864 | 109 → 0 | 0.2095 → 0.0770 | 2.255 → 1.624 |
| MOL | 160,816 / 160,864 | 110 | 0.218 | 3.521 |

All other captures are byte-identical across the two revisions. In particular,
the SIN, ZEA and MOL reversals are present in both versions.

At 3,200 samples across, RMS changes by less than 0.007° for every comparison.
The finer sample finds higher peaks near the disc edge. SIN rises from 6.943°
to 7.847° and ZEA from 13.884° to 15.694°. The AIT comparison is
2.276° → 1.738° on the finer grid, with the highest updated sample near the
south pole at clip (−0.01844, −0.98688). MER's sampled peak rises to 1.782°
at the right seam, and MOL's to 3.723° near a pole. A grid maximum is a
sampled estimate and can miss narrow features. The capture notes include
[separate measurements for the two polar caps](../../tools/capture/README.md#polar-cap-ray-errors).

The analytic inverse agrees with captured interior vertex directions to within
0.000003° across both revisions. This check compares more than 12,000 records
per capture within a clip radius of 0.98, away from the border retry and
singularities. Error between vertices can be considerably larger.

## Reproduce the numbers

From the repository root, run `bun checks/hips-rim/measure.ts`. It evaluates
all captures on a grid 640 samples wide, with height derived from the display
aspect ratio. The output contains analytic-domain and covered center counts,
whole-mesh reversal counts, sampled error statistics and interior vertex
agreement. Pass a different width up to 2,048 as the first argument. For a
fine-grid RMS and peak comparison with bounded memory, run
`bun checks/hips-rim/measure.ts 3200 --dense`. Run
`bun test checks/hips-rim/engine.test.ts` for independent forward-projection
round trips, domain and polar limits, a deliberately reversed test triangle
and checks against all seven captured meshes.

To regenerate the precomputed comparison shown on the page, run
`bun checks/hips-rim/overview-data.ts > checks/hips-rim/overview-data.json`.
The overview test recomputes these numbers from the captures.
