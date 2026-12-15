# Wide view with no Allsky image

[Aladin Lite #444](https://github.com/cds-astro/aladin-lite/pull/444) changes
how the viewer draws an image survey with tiles available but no Allsky atlas.
The comparison uses its [parent](https://github.com/cds-astro/aladin-lite/commit/ed7a7895be3a907858aa78fc871682c1b5e013e3),
[proposed change](https://github.com/cds-astro/aladin-lite/commit/985a615def2fb5619e724e7bef483a3ee1e5f659)
and a [develop snapshot](https://github.com/cds-astro/aladin-lite/commit/7cf8b0f0d31903c5328c44121fef901f45b1f234).

## Reproduce

Use the [capture toolchain](../capture/README.md) and a separate scratch directory.
After cloning the Aladin Lite source and installing the tools, run

```sh
git -C "$aladin_sources" fetch https://github.com/cds-astro/aladin-lite.git \
  985a615def2fb5619e724e7bef483a3ee1e5f659 7cf8b0f0d31903c5328c44121fef901f45b1f234
sh tools/tile-fallback/run.sh "$aladin_sources" /path/to/scratch/tile-fallback
```

The optional third argument overrides `public/checks/tile-fallback/captures`.
The build helper archives each pinned revision and builds it in scratch. With existing
bundles, repeat just the viewer run with
`node tools/tile-fallback/check.mjs /path/to/scratch/tile-fallback /path/to/captures`.

## Read the result

WebKit loads a local PNG survey with 64×64 tiles. The server assigns one distinct RGB
colour per order-zero HEALPix cell, inherited by every nested descendant. It serves
no Allsky file. Each trial opens a fresh page at the same target. The AIT view covers
the whole sky at 360° and a small control field at 5°.

* `tilesLoaded` counts unique successful tile response paths in the browser. The
  separate base count includes only order zero. An Allsky request would return 404.
* `centerPixel` samples the central RGB pixel of the actual 960×540 screenshot.
  `probe` is the response from `viewer.getBaseImageLayer().readPixel()` at the
  same screen location.
* `filledPercent` counts pixels within 6 of any palette colour on each 8-bit RGB
  channel as a percentage of the **entire** viewport. This includes the empty
  corners outside the projection and any overlaid controls in the denominator.
  `cellsSeen` counts palette colours with more than ten matching pixels.

In the recorded view all three wide trials load the twelve base tiles and
return RGBA (71,116,202,255) at the centre. The proposed change displays all
twelve colours. The parent and develop snapshots show none. At 5° all three
show the same four colours and the centre agrees with the probe.
