# Spectral hover labels before and after the fix

Compare [Aladin Lite #408](https://github.com/cds-astro/aladin-lite/pull/408)
at [eb9e826f](https://github.com/cds-astro/aladin-lite/tree/eb9e826f4710a9e4a50a8c0173788b3581964016)
with [the two changes to the spectral widget](https://github.com/cdeil/aladin-lite/compare/eb9e826f4710a9e4a50a8c0173788b3581964016...911620601e925b27fc72f8607cb02074da00c9a5).
The check uses WebKit and synthetic FITS data. It covers these two builds of the proposal.

Follow the [capture prerequisites](../capture/README.md), clone Aladin Lite and use a
separate scratch directory for the build.

```sh
git -C "$aladin_sources" fetch https://github.com/cds-astro/aladin-lite.git eb9e826f4710a9e4a50a8c0173788b3581964016
git -C "$aladin_sources" fetch https://github.com/cdeil/aladin-lite.git 911620601e925b27fc72f8607cb02074da00c9a5
sh tools/spectral-labels/run.sh "$aladin_sources" /path/to/scratch/spectral-labels
```

The optional third argument overrides `public/checks/spectral-labels/captures`. With
existing bundles run `node tools/spectral-labels/check.mjs /path/to/scratch/spectral-labels /path/to/captures`.
The browser reads generated FITS data only from the loopback server. The original
captures are in the output directory and the fixed captures are in its `after/`
subdirectory. Each has a manifest and 15 widget screenshots.

## Known input

`cube.mjs` generates 64×64×4 primary FITS images with big-endian Float32 samples.
Two adjacent spectral slabs at spatial order 2, spectral tile order 6 contain three
constant planes. Cells 246, 247 and 248 at spectral sample order 8 have values 18, 34
and 11 respectively. All other planes in those slabs contain NaN. Coarser levels
average the finite planes in each bin.

The order-8 grid has 512 logarithmic bins with lower edges
`e(i) = 10^(−18 + 56 i / 512)` Hz. Integer FITS pixel coordinates correspond to
bin centres `e(i + 0.5)`. The viewer's
[coordinate iterator](https://github.com/cds-astro/aladin-lite/blob/eb9e826f4710a9e4a50a8c0173788b3581964016/src/core/src/healpix/cell.rs#L578-L587)
uses the [first hash of each cell](https://github.com/cds-astro/aladin-lite/blob/eb9e826f4710a9e4a50a8c0173788b3581964016/src/core/src/math/quantity/mod.rs#L19-L22).
We therefore set the cursor to a bin centre but compare each hover coordinate with
the **lower edge** of its own cell. Reference wavelength is `c / e(i)` in metres.
Reference radio velocity is `c (1 − e(i) / f₀)` in metres per second, with test rest
frequency `f₀ = 1.15 GHz` and `c = 299792458 m/s`, following the
[widget's conversions](https://github.com/cds-astro/aladin-lite/blob/eb9e826f4710a9e4a50a8c0173788b3581964016/src/js/SpectraDisplayer.js#L87-L108).

## Controls and measurements

The widget requests 150 samples on either side of the cursor. Centre cell 246 starts
the sample window at 96, exactly on a four-channel boundary. Moving to 247 or 248
starts the window one or two samples later. In this build
[coordinates are appended by slab and values clipped to the window](https://github.com/cds-astro/aladin-lite/blob/eb9e826f4710a9e4a50a8c0173788b3581964016/src/core/src/spectra_displayer.rs#L447-L535).
There are 304 coordinates but only 300 samples, including 297 NaNs. The first
coordinate remains at cell 96 in all three cases.

| Centre cell | Axis | Value 18 at cell 246 | Expected |
| ---: | --- | ---: | ---: |
| 246 | Frequency | 805.84 MHz | 805.84 MHz |
| 247 | Frequency | 626.43 MHz | 805.84 MHz |
| 248 | Frequency | 486.97 MHz | 805.84 MHz |
| 246 | Wavelength | 478.57 mm | 372.02 mm |
| 246 | Radio velocity | 136,488 km/s | 89,718 km/s |

The last two rows return to the aligned window to separate the unit change from
the clipping offset. The widget [reverses the values](https://github.com/cds-astro/aladin-lite/blob/eb9e826f4710a9e4a50a8c0173788b3581964016/src/js/SpectraDisplayer.js#L215-L233)
while [the hover reads both arrays at the same index](https://github.com/cds-astro/aladin-lite/blob/eb9e826f4710a9e4a50a8c0173788b3581964016/src/js/SpectraDisplayer.js#L982-L998).

The fix crops coordinates and values together, then looks up the matching
coordinate when the plotted values run in reverse. The widget has 300
coordinates for 300 samples. All 15 labels agree with the expected cells,
compared with 3 of 15 before. For example, the radio velocity of the 11-count
sample changes from +201,108 to −47,842 km/s.

The script selects the unit dropdown and moves the pointer over each finite sample.
It reads the two yellow canvas text draws and verifies the hovered value. It then
finds the unique frequency in the plot's coordinate array that produces the displayed
text, independently of the lookup index, and saves an unscaled crop of the widget.
The manifest records the text in `observed`, the matched frequency in `labelHz`, the
analytical lower edge in `expectedHz`, and the corresponding SI quantity in `expected`.
The original offsets and the corrected labels are both asserted on every run.
