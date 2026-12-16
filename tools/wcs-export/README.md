# Where does the PNG put a star?

[Aladin Lite 3.9.5](https://www.npmjs.com/package/aladin-lite/v/3.9.5)
reports star A at (536.56, 324.21) in the mirrored view. Its PNG ring is
centred at (537, 324). The embedded FITS header puts the same sky coordinate
at (100.31, 101.93). Changing only the horizontal sign moves the prediction
to (539.69, 101.93). The vertical miss is still 222 pixels.

[Explore the views](https://cdeil.github.io/aladin-lite-checks/checks/wcs-export/),
[try the fix](https://cdeil.github.io/aladin-lite-checks/checks/wcs-export/?case=mirror&header=fixed)
or inspect the [measurements](../../public/checks/wcs-export/measurements.json).
Each row gives the largest Euclidean distance from the viewer's
`world2pix` result across seven synthetic stars, in pixels.

| View | PNG header | Sign only | Reference header | PNG ring centre |
| --- | ---: | ---: | ---: | ---: |
| TAN 1°, 27° roll, mirrored | 489.62 | 222.30 | <0.001 | 0.49 |
| TAN 1°, 0° roll, mirrored | 489.62 | 0.0062 | <0.001 | 0.58 |
| TAN 1°, 27° roll | 0.0062 | — | <0.001 | 0.49 |
| TAN 110°, 0° roll | 91.10 | — | <0.001 | 0.54 |
| SIN 110°, 0° roll | 36.68 | — | <0.001 | 0.55 |

## Check the fix on develop

The [develop build](https://github.com/cds-astro/aladin-lite/commit/7cf8b0f0d31903c5328c44121fef901f45b1f234)
reproduced the 3.9.5 measurements exactly. The [patch](https://github.com/cdeil/aladin-lite/compare/7cf8b0f0d31903c5328c44121fef901f45b1f234...97c26d3831fc862b7719f7213a5d0483ba4b28a7)
accounts for reflection and rotation, and computes scale on the projection plane.
“With fix” uses the embedded headers from [five new PNG exports](../../public/checks/wcs-export/fixed.json).
All 35 predicted positions match the viewer to better than 0.001 px.
The viewer coordinates and measured PNG ring centres stay unchanged.
Both source builds report version 3.9.5 in their package metadata.
The git revisions distinguish them.

## What is measured

[capture.mjs](capture.mjs) opens a fresh view for each export in headless
Chromium. It uses a black synthetic HiPS survey, a 640 × 420 viewport,
device pixel ratio 1 and a fixed ICRS centre at RA 125°, Dec −17°.
The three narrow views share one catalogue. The two wide views share a
second. The field angle is horizontal. The script calls `setRotation`
before `reverseLongitude` and uses the default PNG export at native size.

- **Viewer** records `world2pix` at each input RA and Dec.
- **PNG** locates seven differently coloured catalogue rings directly in the
  exported pixels. Threshold each RGB channel above 127 and take the centre
  of each colour's bounding box. The default 142 × 83 logo area is excluded
  and all rings lie clear of it. The script checks each ring's area and
  requires its centre to be within 1.5 px of the viewer. This checks raster
  placement at pixel resolution. Antialiasing and rounding limit precision.
- **Exported** uses the actual `Spatial.FITSheader` from the PNG's AVM
  metadata. [project.py](project.py) checks it against
  [`getViewWCS()`](https://github.com/cds-astro/aladin-lite/blob/01fcb0bf08114cde66bfd1f0a96b103ed04e611a/src/js/Aladin.js#L2648-L2736),
  then projects the catalogue through Astropy WCS. The
  [exporter](https://github.com/cds-astro/aladin-lite/blob/01fcb0bf08114cde66bfd1f0a96b103ed04e611a/src/js/AvmUtils.js#L143-L171)
  also writes scalar AVM fields such as `Spatial.Rotation`. This check
  uses the FITS keywords alone. It does not test readers that reconstruct
  a WCS from the other AVM fields.

Coordinates run right and down from the top left. The first pixel centre
is (0.5, 0.5). Convert one-based FITS coordinates (x, y) to image coordinates with
`(x − 0.5, height + 0.5 − y)`. The JSON retains numerical precision for
recalculation. The small geometric errors do not establish subpixel
accuracy for the PNG raster.

## Two predictions

Both predictions change only metadata in memory. The parameters follow
from the requested camera settings. The viewer is unmodified and the
markers play no role in choosing the parameters.

**Sign only** makes `CDELT1` positive for a mirror, leaving all other
keywords unchanged. This works to within 0.01 px at zero roll.
After a 27° roll the reflected view reports −27°, yielding
`LONPOLE = 207°`. The unmirrored control has `LONPOLE = 153°`.

**Reference** keeps the orientation of the plane before the horizontal
flip. For these centred zenithal views use `LONPOLE = 180° − requested roll`
and encode the flip in the sign of `CDELT1` alone. For horizontal field
angle `F` in radians and width `W` in pixels, compute the plane scale
in degrees per pixel as follows.

| Projection | Scale |
| --- | --- |
| TAN, gnomonic | `(180 / π) × tan(F / 2) / (W / 2)` |
| SIN, orthographic | `(180 / π) × sin(F / 2) / (W / 2)` |

Set `CDELT2` to this scale and `CDELT1` to its negative for ordinary views
or its positive for mirrors. At 1° the field angle divided by the width is
a close approximation. At 110° it puts the TAN stars too far from the
centre and the SIN stars too close. The reference check requires agreement
with the viewer to 0.02 px for all 35 positions. Other projections, resized
exports and other pixel ratios are outside this comparison.

## Reproduce the release

From the repository root, use Bun, Node 26 with npm, uv and a fresh scratch
directory. The viewer comes from the published npm package. The capture
blocks external requests and needs no sky service.

```sh
bun install --frozen-lockfile
node_modules/.bin/playwright install chromium

work=$(mktemp -d)
npm pack --silent --ignore-scripts --pack-destination "$work" aladin-lite@3.9.5
tar -xzf "$work/aladin-lite-3.9.5.tgz" -C "$work"
uv venv --python 3.12 "$work/venv"
uv pip install --python "$work/venv/bin/python" astropy==7.2.0 numpy==2.5.5

node tools/wcs-export/capture.mjs "$work/package" "$work" > "$work/capture.json"
"$work/venv/bin/python" -I tools/wcs-export/project.py "$work/capture.json" > "$work/measurements.json"
diff -u public/checks/wcs-export/measurements.json "$work/measurements.json"
```

The optional second argument to the capture script saves all five PNGs in
the scratch directory for inspection. The Python step prints the maximum
offsets to standard error. Inspect any differences before replacing the
site's JSON. Last digits and ring bounds can vary across platforms.
For this check the site uses only the synthetic measurements.
The viewer, logo and survey stay local during capture.

## Reproduce the two source builds

Use the [source build prerequisites](../capture/README.md) and the Python
environment from the release example. Use a fresh scratch directory for the two bundles.

```sh
before=7cf8b0f0d31903c5328c44121fef901f45b1f234
after=97c26d3831fc862b7719f7213a5d0483ba4b28a7
git -C "$aladin_sources" fetch https://github.com/cds-astro/aladin-lite.git "$before"
git -C "$aladin_sources" fetch https://github.com/cdeil/aladin-lite.git "$after"
sh tools/capture/build.sh "$aladin_sources" "$work" "before:$before" "after:$after"
node tools/wcs-export/capture.mjs "$work/before" "$work/before" "$before" > "$work/before.json"
node tools/wcs-export/capture.mjs "$work/after" "$work/after" "$after" > "$work/after.json"
"$work/venv/bin/python" -I tools/wcs-export/project.py "$work/before.json" > "$work/develop.json"
"$work/venv/bin/python" -I tools/wcs-export/project.py "$work/after.json" --fixed > "$work/fixed.json"
sed '/"revision":/d' "$work/develop.json" | diff -u "$work/measurements.json" -
diff -u public/checks/wcs-export/fixed.json "$work/fixed.json"
```

The script checks the measured PNG headers against the viewer API in all builds.
The `--fixed` run additionally checks the rotation, both pixel scales, and the
0.001 px geometric tolerance on the actual exported coordinates.
