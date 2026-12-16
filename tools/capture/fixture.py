"""Render analytic Gaussian spots at nested-HEALPix pixel centers as a synthetic HiPS."""
import argparse
import json
import math
import struct
import zlib
from pathlib import Path

TILE_ORDER = 3
WIDTH = 64
COLUMNS = 27
ROWS = 29
PANE = [
    ("rim-north-east", "Northeast rim", -0.8748, 0.4582, 0.16, "An off-center streak near the northern rim."),
    ("rim-north-west", "Northwest rim", 0.87585, 0.4698, 0.16, "A spot very close to the rim."),
    ("rim-south-east", "Southeast rim", -0.87084, -0.47052, 0.16, "A faintly displaced spot near the southern rim."),
    ("rim-south-west", "Southwest rim", 0.87084, -0.47052, 0.16, "The southern rim spot reflected in longitude."),
    ("control", "Rim control", -0.95225, 0.2018, 0.16, "A source at normalized radius 0.9734, in the outer 6% of the map."),
    ("polar-south", "South polar cap", -0.0184, -0.986875, 0.12, "A compact spot in a polar triangle with larger local direction error."),
    ("polar-north", "North polar cap", -0.0184, 0.986875, 0.12, "The polar spot reflected in latitude."),
]
FACE_ROW = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4]
FACE_LONGITUDE = [1, 3, 5, 7, 0, 2, 4, 6, 1, 3, 5, 7]


def vector(lon, lat):
    return math.cos(lat) * math.cos(lon), math.cos(lat) * math.sin(lon), math.sin(lat)


def pixel_center(nside, face, i, j):
    # HEALPix rings and face longitude offsets. i and j are nested face coordinates.
    ring = FACE_ROW[face] * nside - i - j - 1
    if ring < nside:
        columns = ring
        z = 1 - (columns / nside) ** 2 / 3
    elif ring > 3 * nside:
        columns = 4 * nside - ring
        z = (columns / nside) ** 2 / 3 - 1
    else:
        columns = nside
        z = (2 * nside - ring) * 2 / (3 * nside)
    phi = (FACE_LONGITUDE[face] + (i - j) / columns) * math.pi / 4
    xy = math.sqrt(1 - z * z)
    return xy * math.cos(phi), xy * math.sin(phi), z


def nested(i, j):
    return sum(((i >> bit) & 1) << (2 * bit) | ((j >> bit) & 1) << (2 * bit + 1)
               for bit in range(TILE_ORDER))


def make_png(path, width, height, rows):
    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))

    contents = b"".join(b"\0" + row for row in rows)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(contents)) + chunk(b"IEND", b""))


def ait_spots():
    for key, title, x, y, sigma, description in PANE:
        # Invert normalized Hammer–Aitoff. Astronomical longitude increases to the left.
        remaining = 1 - x * x - y * y
        z = math.sqrt(1 + remaining)
        lon = 2 * math.atan2(-x * z, remaining)
        lat = math.asin(y * z)
        yield {
            "id": key, "title": title, "description": description,
            "projection": "AIT", "x": x, "y": y,
            "longitude": math.degrees(lon) % 360, "latitude": math.degrees(lat),
            "sigmaDegrees": sigma,
        }


def render(root, spots):
    tile_dir = root / "Norder3" / "Dir0"
    tile_dir.mkdir(parents=True, exist_ok=True)
    (root / "properties").write_text(
        "creator_did = ivo://example.test/ait-rim\n"
        "obs_title = Analytic Gaussian spots\nhips_version = 1.4\n"
        "hips_order = 3\nhips_order_min = 3\nhips_tile_width = 64\n"
        "hips_tile_format = png\nhips_frame = equatorial\n"
    )
    (root / "spots.json").write_text(json.dumps(spots, indent=2) + "\n")
    directions = [(vector(math.radians(s["longitude"]), math.radians(s["latitude"])),
                   math.radians(s["sigmaDegrees"])) for s in spots]
    grid = 1 << TILE_ORDER
    atlas = [bytearray(COLUMNS * WIDTH * 3) for _ in range(ROWS * WIDTH)]
    black = bytes(WIDTH * 3)
    make_png(root / "empty.png", WIDTH, WIDTH, [black] * WIDTH)
    for face in range(12):
        for i in range(grid):
            for j in range(grid):
                tx, ty, tz = pixel_center(grid, face, i, j)
                adjacent = [(v, sigma) for v, sigma in directions
                            if tx * v[0] + ty * v[1] + tz * v[2] >= math.cos(math.radians(13))]
                if not adjacent:
                    continue
                rows = [bytearray(WIDTH * 3) for _ in range(WIDTH)]
                for py in range(WIDTH):
                    for px in range(WIDTH):
                        a, b, c = pixel_center(grid * WIDTH, face, i * WIDTH + py, j * WIDTH + px)
                        value = 0
                        for (vx, vy, vz), sigma in adjacent:
                            # Squared chord distance equals 2(1 − dot). Over this subdegree fixture
                            # the difference from a spherical angular Gaussian is negligible.
                            distance = max(0, 1 - (a * vx + b * vy + c * vz))
                            if distance < 15 * sigma * sigma:
                                value = max(value, round(255 * math.exp(-distance / (sigma * sigma))))
                        rows[py][px * 3] = value
                if not any(any(row) for row in rows):
                    continue
                tile = face * grid * grid + nested(i, j)
                make_png(tile_dir / f"Npix{tile}.png", WIDTH, WIDTH, rows)
                left = tile % COLUMNS * WIDTH * 3
                top = tile // COLUMNS * WIDTH
                for offset, row in enumerate(rows):
                    atlas[top + offset][left:left + len(row)] = row
    make_png(root / "Norder3" / "Allsky.png", COLUMNS * WIDTH, ROWS * WIDTH, atlas)


def other_spots(code):
    # The same clip-space location samples different sky positions in each projection.
    # Test the Mercator seam separately. Its right endpoint is half-open.
    x, y = (-0.87084, -0.47052)
    if code == "MER":
        x, y = (0.984, 0.125)
    points = [("edge", "Edge", x, y, 0.16)]
    if code == "MOL":
        points.extend([
            ("north", "North polar cap", -0.0184, 0.986875, 0.12),
            ("south", "South polar cap", -0.0184, -0.986875, 0.12),
        ])
    for key, title, x, y, sigma in points:
        r = math.hypot(x, y)
        if code == "MOL":
            theta = math.asin(y)
            lon = -math.pi * x / math.cos(theta)
            lat = math.asin((2 * theta + math.sin(2 * theta)) / math.pi)
        elif code == "MER":
            lon = -math.pi * x
            lat = math.asin(math.tanh(math.pi * y))
        else:
            angle = {
                "TAN": math.atan(math.pi * r),
                "STG": 2 * math.atan(math.pi * r / 2),
                "SIN": math.asin(r),
                "ZEA": 2 * math.asin(r),
            }[code]
            lon = math.atan2(-x * math.sin(angle) / r, math.cos(angle))
            lat = math.asin(y * math.sin(angle) / r)
        yield {
            "id": f"{code.lower()}-{key}", "title": f"{code} {title}",
            "description": "Synthetic source at the selected projected position.",
            "projection": code, "x": x, "y": y,
            "longitude": math.degrees(lon) % 360, "latitude": math.degrees(lat),
            "sigmaDegrees": sigma,
        }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--all-projections", action="store_true")
    args = cli.parse_args()
    render(args.directory, list(ait_spots()))
    if args.all_projections:
        for projection in ["MOL", "TAN", "STG", "SIN", "ZEA", "MER"]:
            render(args.directory.parent / projection, list(other_spots(projection)))
