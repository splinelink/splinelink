"""The chain's parts as they are printed: G-code to a mesh of the plastic, one bead swept along every extrusion.

    uv run python experiments/printed_look/beads.py PLATE.gcode [MORE.gcode ...] --out out/printed

Reads G-code from PrusaSlicer, OrcaSlicer, Bambu Studio or Cura, Prusa's .bgcode, and the .gcode.3mf that Orca and Bambu save. The link, the
start link and the end pin may be on one plate or in files of their own, anywhere and at any turn. Each is written as
link.npz, start.npz or end.npz (v, n, f, white: corners, their normals, triangles, and which of these are the white
filament), mm, with its pin axis on the origin, its sleeve towards -x and its foot on z = 0. render.py draws them.
"""
from __future__ import annotations

import argparse
import gzip
import math
import re
import struct
import zipfile
import zlib
from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np
import shapely
import trimesh
from shapely import affinity

ROOT = Path(__file__).resolve().parents[2]
RIM_FOOT = 12.65                # the rim, printed in white, is what is above this (docs/snap-chain.md)
NOT_THE_PART = re.compile(r"custom|skirt|brim|support|prime|wipe|tower|flush", re.I)
INSIDE = re.compile(r"^(internal infill|sparse infill|fill)$", re.I)      # never seen
COMMAND = re.compile(r"[A-Z]?[\d.]*")       # .bgcode leaves out the space after it
TOOL = re.compile(r"T1?\d")
WORD = re.compile(r"([A-Z])(-?\d*\.?\d+)")
FILAMENT = math.pi * 1.75**2 / 4
# A bead's sides bulge by this much. A free bead's would by half its height (0.1); the layers melt together.
BULGE = 0.05
SIDE = 5                        # points up a bead's side
# A path that turns less than this between two short lines is a curve that the slicer cut into lines. A long line is one.
CURVE, SHORT = math.radians(28), 1.5


@dataclass
class Bead:
    xy: np.ndarray              # (n, 2)
    width: np.ndarray           # (n,)
    top: float
    height: float
    kind: str                   # the slicer's word for it
    white: bool                 # printed after the color change


def unshrink(data: bytes, size: int, window: int) -> bytes:
    """Heatshrink with a lookahead of 4 bits: a literal after a 1 bit; after a 0, how far back to copy from and how much."""
    out = bytearray()
    bits = held = at = 0

    def take(n: int) -> int:
        nonlocal bits, held, at
        while held < n:
            bits, held, at = (bits << 8) | data[at], held + 8, at + 1
        held -= n
        got = bits >> held
        bits &= (1 << held) - 1
        return got

    while len(out) < size:
        if take(1):
            out.append(take(8))
        else:
            back, n = take(window) + 1, take(4) + 1
            for _ in range(n):
                out.append(out[-back])
    return bytes(out)


def unpack(data: bytes) -> str:
    """MeatPack: the commonest 15 characters are half a byte each, the first in the low half; 15 says a whole one follows."""
    out = bytearray()
    packed = no_spaces = False
    i = 0
    while i < len(data):
        c = data[i]
        if c == 0xFF and data[i + 1:i + 2] == b"\xff":
            command = data[i + 2]
            packed = {251: True, 250: False, 249: False}.get(command, packed)
            no_spaces = {247: True, 246: False, 249: False}.get(command, no_spaces)
            i += 3
            continue
        i += 1
        if not packed:
            out.append(c)
            continue
        common = b"0123456789.E\nGX" if no_spaces else b"0123456789. \nGX"
        for half in (c & 15, c >> 4):
            if half == 15:
                out.append(data[i])
                i += 1
            else:
                out.append(common[half])
                if half == 12 and c & 15 == 12:         # nothing but filling after a line's end
                    break
    return out.decode("utf-8", "replace")


def binary(data: bytes) -> str:
    """The G-code in Prusa's .bgcode (github.com/prusa3d/libbgcode, doc/specifications.md)."""
    checked = struct.unpack_from("<H", data, 8)[0]
    at, text = 10, []
    while at < len(data):
        kind, squeezed, size = struct.unpack_from("<HHI", data, at)
        at += 8
        stored = size
        if squeezed:
            stored = struct.unpack_from("<I", data, at)[0]
            at += 4
        encoding = struct.unpack_from("<H", data, at)[0]
        at += 6 if kind == 5 else 2             # a thumbnail's has its size too
        if kind == 1:
            block = data[at:at + stored]
            if squeezed:
                block = zlib.decompress(block) if squeezed == 1 else unshrink(block, size, 11 if squeezed == 2 else 12)
            text.append(unpack(block) if encoding else block.decode("utf-8", "replace"))
        at += stored + 4 * checked
    return "".join(text)


def gcode(path: Path) -> str:
    data = path.read_bytes()
    if data[:4] == b"GCDE":
        return binary(data)
    if path.suffix.lower() != ".3mf":
        return data.decode("utf-8", "replace")
    with zipfile.ZipFile(path) as z:
        plates = sorted(n for n in z.namelist() if n.endswith(".gcode"))
        if not plates:
            raise ValueError(f"{path.name} holds no G-code. Slice the plate first, then export the sliced file.")
        return "\n".join(z.read(n).decode("utf-8", "replace") for n in plates)


def read(text: str) -> list[Bead]:
    """Every extrusion of the parts themselves."""
    x = y = z = e = 0.0
    relative = relative_e = False
    height, width, kind = 0.2, None, ""
    changed, tool = False, None
    beads: list[Bead] = []
    run: list[tuple[float, float]] = []
    widths: list[float] = []

    def close() -> None:
        if len(run) > 1 and not NOT_THE_PART.search(kind):
            beads.append(Bead(np.array(run), np.array([widths[0], *widths]), z, height, kind, changed))
        run.clear()
        widths.clear()

    for line in text.splitlines():
        code, _, note = line.partition(";")
        code = code.strip().upper()
        if not code:
            key, _, value = (s.strip() for s in note.partition(":"))
            if key.upper() in ("TYPE", "FEATURE"):
                close()
                kind = value
            elif key.upper() in ("WIDTH", "LINE_WIDTH"):
                width = float(value)
            elif key.upper() in ("HEIGHT", "LAYER_HEIGHT"):
                close()
                height = float(value)
            continue
        g = COMMAND.match(code)[0]
        at = {k: float(v) for k, v in WORD.findall(code[len(g):])}
        if g == "M600":
            close()
            changed = True
        elif TOOL.fullmatch(g):                 # a printer with several filaments goes back and forth
            close()
            tool = tool or g
            changed = g != tool
        elif g in ("M82", "M83"):
            relative_e = g == "M83"
        elif g in ("G90", "G91"):
            relative = g == "G91"
        elif g == "G92":
            e = at.get("E", e)
        elif g in ("G0", "G1", "G2", "G3"):
            x1, y1, z1 = ((at.get(k, 0) + p) if relative else at.get(k, p) for k, p in (("X", x), ("Y", y), ("Z", z)))
            out = 0.0
            if "E" in at:
                out = at["E"] if relative_e else at["E"] - e
                e += out
            if z1 != z:
                close()
                z = z1
            to = [(x1, y1)]
            if g in ("G2", "G3") and ("I" in at or "J" in at):
                cx, cy = x + at.get("I", 0), y + at.get("J", 0)
                a, b = math.atan2(y - cy, x - cx), math.atan2(y1 - cy, x1 - cx)
                if g == "G2" and b >= a:
                    b -= 2 * math.pi
                if g == "G3" and b <= a:
                    b += 2 * math.pi
                turns = np.linspace(a, b, max(1, int(abs(b - a) / 0.1)) + 1)[1:]
                r = math.hypot(x - cx, y - cy)
                to = [(cx + r * math.cos(t), cy + r * math.sin(t)) for t in turns]
            far = sum(math.dist(p, q) for p, q in zip([(x, y), *to], to, strict=False))
            if out > 0 and far > 1e-4:
                run = run or [(x, y)]
                run += to
                # Cura gives no width: what is pushed out fills a bead with round sides.
                widths += [width or out * FILAMENT / far / height + height * (1 - math.pi / 4)] * len(to)
            elif far > 1e-4 or out < 0:
                close()
            x, y = x1, y1
    close()
    if not beads:
        raise ValueError("No extrusions found. Is this a sliced file (G-code), not a project or a model?")
    if not any(b.white for b in beads):         # a file without the change
        beads = [replace(b, white=b.top - b.height / 2 > RIM_FOOT) for b in beads]
    return beads


def rounded(xy: np.ndarray, width: np.ndarray, closed: bool) -> tuple[np.ndarray, np.ndarray]:
    """More points along the curves that the slicer cut into lines; corners stay."""
    d = np.diff(xy, axis=0)
    far = np.hypot(*d.T)
    d /= far[:, None]
    before, after = np.vstack([d[-1:] if closed else d[:1], d]), np.vstack([d, d[:1] if closed else d[-1:]])
    longest = np.maximum(np.r_[far[-1:] if closed else far[:1], far], np.r_[far, far[:1] if closed else far[-1:]])
    smooth = ((before * after).sum(1) > math.cos(CURVE)) & (longest < SHORT)
    along = before + after
    along /= np.linalg.norm(along, axis=1)[:, None].clip(1e-6)
    points, widths = [xy[:1]], [width[:1]]
    for i, length in enumerate(far):
        a, b = along[i] if smooth[i] else d[i], along[i + 1] if smooth[i + 1] else d[i]
        bend = math.acos(float(np.clip(a @ d[i], -1, 1))) + math.acos(float(np.clip(b @ d[i], -1, 1)))
        n = 1 if length < 0.1 else min(8, 1 + int(bend / 0.1))
        t = (np.arange(1, n + 1) / n)[:, None]
        points.append((2 * t**3 - 3 * t**2 + 1) * xy[i] + (t**3 - 2 * t**2 + t) * length * a
                      + (3 * t**2 - 2 * t**3) * xy[i + 1] + (t**3 - t**2) * length * b)
        widths.append(width[i] + (width[i + 1] - width[i]) * t[:, 0])
    return np.vstack(points), np.concatenate(widths)


def sweep(beads: list[Bead]) -> dict[str, np.ndarray]:
    """The beads' surfaces, each on its own: where two meet, they pass through each other."""
    lean = np.linspace(-np.pi / 2, np.pi / 2, SIDE)
    around = 2 * SIDE
    cap = np.radians([80, 50, 20])
    corners, normals, faces, white, base = [], [], [], [], 0
    for b in beads:
        if INSIDE.match(b.kind):
            continue
        keep = np.r_[True, np.hypot(*np.diff(b.xy, axis=0).T) > 0.01]
        xy, w = b.xy[keep], b.width[keep]
        if len(xy) < 2:
            continue
        gap = math.dist(xy[0], xy[-1])
        closed = len(xy) > 6 and gap < 0.6 * w[0]
        if closed and gap > 0.01:
            xy, w = np.vstack([xy, xy[:1]]), np.r_[w, w[:1]]
        xy, w = rounded(xy, w, closed)
        d = np.diff(xy, axis=0)
        d /= np.linalg.norm(d, axis=1)[:, None].clip(1e-9)
        before, after = np.vstack([d[-1:] if closed else d[:1], d]), np.vstack([d, d[:1] if closed else d[-1:]])
        m = before + after
        size = np.linalg.norm(m, axis=1)[:, None]
        m = np.where(size > 1e-3, m / size.clip(1e-3), after)
        half = w / 2 / (m * after).sum(1).clip(0.72, 1)
        if closed:
            half[[0, -1]] *= 1.06               # the seam: a little more plastic where a loop closes
        else:                                   # blunt ends: the nozzle presses them flat
            a, z = w[0] / 2, w[-1] / 2
            xy = np.vstack([xy[0] - np.outer(np.sin(cap), d[0]) * a, xy, xy[-1] + np.outer(np.sin(cap[::-1]), d[-1]) * z])
            m = np.vstack([np.repeat(d[:1], 3, 0), m, np.repeat(d[-1:], 3, 0)])
            half = np.r_[np.sqrt(np.cos(cap)) * a, half, np.sqrt(np.cos(cap[::-1])) * z]
        # Round the bead's section: up its right side, down its left.
        right = np.c_[m[:, 1], -m[:, 0]]
        out = half[:, None] - np.minimum(BULGE, half * 0.9)[:, None] * (1 - np.cos(lean))
        out = np.hstack([out, -out[:, ::-1]])
        rise = np.r_[np.sin(lean), np.sin(lean)[::-1]]
        up = b.top + (rise - 1) * b.height / 2
        side, top = np.r_[np.cos(lean), -np.cos(lean)] * b.height / 2, rise * BULGE
        side, top = side / np.hypot(side, top), top / np.hypot(side, top)
        n = len(xy)
        corners.append(np.dstack([xy[:, None] + out[..., None] * right[:, None], np.broadcast_to(up, (n, around))]).reshape(-1, 3))
        normals.append(np.dstack([side[None, :, None] * right[:, None], np.broadcast_to(top, (n, around))]).reshape(-1, 3))
        i, j = (k.ravel() for k in np.meshgrid(np.arange(n - 1), np.arange(around), indexing="ij"))
        k = (j + 1) % around
        q = np.stack([i * around + j, (i + 1) * around + j, (i + 1) * around + k, i * around + k], 1) + base
        faces += [q[:, :3], q[:, [0, 2, 3]]]
        white.append(np.full(2 * len(q), b.white))
        base += n * around
    return {"v": np.vstack(corners).astype(np.float32), "n": np.vstack(normals).astype(np.float32),
            "f": np.vstack(faces).astype(np.int32), "white": np.concatenate(white)}


def footprint(beads: list[Bead]) -> shapely.Geometry:
    return shapely.union_all([shapely.LineString(b.xy).buffer(float(b.width.mean()) / 2, quad_segs=3) for b in beads])


def parts(beads: list[Bead]) -> dict[str, list[Bead]]:
    """The plate's beads, by part, each part in its own place (the docstring at the top)."""
    found: dict[str, list[Bead]] = {}
    whole = footprint(beads)
    middles = shapely.points([b.xy[0] for b in beads])
    reference = None
    for piece in getattr(whole, "geoms", [whole]):
        mine = [b for b, inside in zip(beads, shapely.covers(piece.buffer(0.01), middles), strict=True) if inside]
        tallest = max(b.top for b in mine)
        if not 12.8 < tallest < 13.3:
            print(f"Left out something {tallest:.1f} mm tall: the chain's parts are 13.05 mm.")
            continue
        rim = footprint([b for b in mine if b.top > tallest - 0.01]).bounds
        pin = np.array([rim[0] + rim[2], rim[1] + rim[3]]) / 2
        piece = affinity.translate(piece, *-pin)
        turn = 0.0
        name = "end"
        if shapely.hausdorff_distance(shapely.Point(0, 0), piece) > 10:
            if reference is None:
                with gzip.open(ROOT / "models" / "snap-link.stl.gz") as f:
                    link = trimesh.load(f, file_type="stl")
                flat = link.triangles[np.abs(link.triangles_cross[:, 2]) > 1e-6][..., :2]
                reference = shapely.union_all(shapely.polygons(flat))
            for step in (10.0, 1.0, 0.1):       # the turn at which it covers the reference link best
                tried = turn + step * np.arange(-18, 19)
                turn = tried[np.argmax([affinity.rotate(piece, t, origin=(0, 0)).intersection(reference).area for t in tried])]
            # Under its head a link narrows to the pin; the start link is as wide as the head down to its foot.
            waist = footprint([b for b in mine if 4.5 < b.top < 6])
            ahead = affinity.rotate(affinity.translate(waist, *-pin), turn, origin=(0, 0)).bounds[2]
            name = "start" if ahead > 4.0 else "link"
        c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        found.setdefault(name, [replace(b, xy=(b.xy - pin) @ np.array([[c, s], [-s, c]])) for b in mine])
    return found


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="+", type=Path, metavar="GCODE")
    ap.add_argument("--out", type=Path, default=ROOT / "out" / "printed")
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    for file in a.files:
        for name, beads in parts(read(gcode(file))).items():
            mesh = sweep(beads)
            np.savez_compressed(a.out / f"{name}.npz", **mesh)
            lo, hi = mesh["v"].min(0), mesh["v"].max(0)
            layers = len({round(b.top, 3) for b in beads})
            print(f"{file.name}: {name}, {layers} layers, {len(mesh['f'])} triangles, x {lo[0]:.2f} to {hi[0]:.2f}, "
                  f"y {lo[1]:.2f} to {hi[1]:.2f}, z {lo[2]:.2f} to {hi[2]:.2f} mm")


if __name__ == "__main__":
    main()
