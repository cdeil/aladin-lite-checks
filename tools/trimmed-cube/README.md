# Signed integer in a trimmed FITS cube

This compares [develop at 7cf8b0f0](https://github.com/cds-astro/aladin-lite/commit/7cf8b0f0d31903c5328c44121fef901f45b1f234)
with [c13366aa](https://github.com/cds-astro/aladin-lite/commit/c13366aaf2df78a853bc2f0d64adf69198dab396).
Those three commits are the changes of [Aladin Lite #446](https://github.com/cds-astro/aladin-lite/pull/446)
rebased onto develop as part of [#408](https://github.com/cds-astro/aladin-lite/pull/408).
Both tested revisions contain a Cargo lockfile. We stop before the fourth commit
of #408 to isolate the three changes.

Use the [capture prerequisites](../capture/README.md) and a separate scratch directory.
After cloning the Aladin Lite source and installing the tools, run

```sh
git -C "$aladin_sources" fetch https://github.com/cds-astro/aladin-lite.git \
  eb9e826f4710a9e4a50a8c0173788b3581964016 f5b9d6888159e096e3e61ce0f47db21e94ffc4dd
git -C "$aladin_sources" range-diff e6898170..f5b9d688 7cf8b0f0..c13366aa
sh tools/trimmed-cube/run.sh "$aladin_sources" /path/to/scratch/trimmed-cube
```

All three patches should be marked `=` in the range comparison. An optional third
argument overrides `public/checks/trimmed-cube/captures`. With existing builds run
`node tools/trimmed-cube/check.mjs /path/to/scratch/trimmed-cube /path/to/captures`.

## Read the result

The local survey serves a single signed 16-bit FITS cube without a BLANK keyword.
A 40×40×2 data block is stored in a 64×64×4 tile at offset (12,12,2). Each stored
slice has a 16×16 square of −1, surrounded by +1. All other texels lie outside
the data block. The test uses spectral cell 246 in the first stored slice.
The WebKit page hides the spectrum chart so that the sky itself is visible.

The probes sample the viewer's projected positions at a common declination of 30°.
In nested order-2 HEALPix tile 3 those directions correspond to tile offsets
(32,32) inside the −1 square, (46,18) in the +1 surround and (58,6) in a trimmed margin.
The screenshots use the same display cuts of −5 to +1. Probe RGB triples refer
to rendered colours, independent of any raw pixel probing API.

In the recorded 720×720 WebKit view the −1 probe changes from grey level 60
to 169. The +1 probe stays at 254 and the margin at 60. All 17,580 changed
pixels go from background to core grey. The capture checks the signed values
against the linear display cuts with a tolerance of two 8-bit levels, and checks
the two controls for equality across builds.
