"""Reproject a synthetic catalogue with each PNG's own FITS header."""

import json
import math
import sys
from pathlib import Path
from xml.etree import ElementTree

from astropy.io.fits import Header
from astropy.wcs import WCS


def exported_header(case):
    packet = ElementTree.fromstring(case.pop("xmp"))
    text = packet.findtext(".//{*}Spatial.FITSheader")
    if not text:
        raise ValueError("Missing AVM Spatial.FITSheader")
    header = dict(Header.fromstring(text, sep="\n"))
    # FITS strips trailing blanks inside padded string values.
    api = {k: v.rstrip() if isinstance(v, str) else v for k, v in case["header"].items()}
    assert header == api, f"{case['id']} PNG disagrees with getViewWCS()"
    return header


def reference_header(case, header):
    # Radial distance on a unit projection plane at half the horizontal field.
    radial = {"TAN": math.tan, "SIN": math.sin}[case["projection"]]
    radius = radial(math.radians(case["fov"] / 2))
    scale = math.degrees(radius) / (header["NAXIS1"] / 2)
    return {
        **header,
        "CDELT1": scale if case["mirrored"] else -scale,
        "CDELT2": scale,
        "LONPOLE": 180 - case["roll"],
    }


def project(case, data, fixed):
    header = exported_header(case)
    case["header"] = header
    proj = case["projection"]
    width, height = data["width"], data["height"]
    assert (header["NAXIS1"], header["NAXIS2"]) == (width, height)
    assert (header["CRPIX1"], header["CRPIX2"]) == (width / 2 + 0.5, height / 2 + 0.5)
    assert math.dist((header["CRVAL1"], header["CRVAL2"]), data["center"]) < 1e-8
    assert (header["CTYPE1"], header["CTYPE2"]) == ("RA---" + proj, "DEC--" + proj)
    assert header["RADESYS"] == "ICRS" and header["CUNIT1"] == header["CUNIT2"] == "deg"
    sign = abs(header["CDELT1"]) if case["mirrored"] else header["CDELT1"]
    case["correctedHeader"] = reference_header(case, header)
    if fixed:
        for key in ("CDELT1", "CDELT2", "LONPOLE"):
            assert math.isclose(header[key], case["correctedHeader"][key]), key
    else:
        assert math.isclose(abs(header["CDELT1"]) * width, case["fov"])
    stars = case["stars"]
    assert [s["id"] for s in stars] == list("ABCDEFG")
    for mode, metadata in (
        ("exported", header),
        ("signOnly", {**header, "CDELT1": sign}),
        ("corrected", case["correctedHeader"]),
    ):
        pixels = WCS(metadata).all_world2pix([s["sky"] for s in stars], 1)
        for star, (x, y) in zip(stars, pixels, strict=True):
            # FITS (1, 1) is the centre of the bottom-left pixel.
            star[mode] = [float(x - 0.5), float(height + 0.5 - y)]

    for star in stars:
        for mode in ("viewer", "png", "exported", "signOnly", "corrected"):
            x, y = star[mode]
            assert 0 < x < width and 0 < y < height

    def worst(mode):
        return max(math.dist(s[mode], s["viewer"]) for s in stars)

    assert worst("png") < 1.5, "PNG ring misplaced"
    assert worst("corrected") < 0.02, "Reference geometry disagrees with the viewer"
    if fixed:
        assert worst("exported") < 0.001, "Patched PNG disagrees with the viewer"
    modes = ("exported", "signOnly", "corrected", "png")
    errors = ", ".join(f"{mode} {worst(mode):.6g}" for mode in modes)
    print(case["id"], "max distances from viewer in pixels", errors, file=sys.stderr)


data = json.loads(Path(sys.argv[1]).read_text())
assert sys.argv[2:] in ([], ["--fixed"])
assert [case["id"] for case in data["cases"]] == ["mirror", "tan", "sin", "zero", "control"]
for case in data["cases"]:
    project(case, data, fixed=sys.argv[2:] == ["--fixed"])
print(json.dumps(data, indent=2, allow_nan=False))
