"""The scenes of the eight renders on /print/ and /buy/: the chain's three parts, the link from the side, the snap, and the
chain laid flat and against a molding. And the parts' meshes for /print/'s moving picture of the snap, which the page draws
itself (web/src/print/snap/): this writes parts.json beside its code.

    uv run --with cadquery-ocp python experiments/site_renders.py

The renders are drawn from these scenes, with the parts as they are printed, by experiments/printed_look/site_pictures.py.

The parts are the design's own, from models/: the link from the untilted reference, the start link and the end pin from
the print file, which alone has them (docs/snap-chain.md). OpenCascade (cadquery-ocp) reads the STEP files; everything
else is numpy, so the same files give the same meshes on any machine.

Each picture is orthographic, in mm, with x right, y away from the eye and z up, and the table at z = 0. The light comes
from the upper left, and the shadows fall to the lower right on a transparent background: the pages put their own gray
behind it. A picture's size is what its scene takes, so after a change set the <img>'s width and height to it;
tests/test_site_renders.py checks them.
"""
from __future__ import annotations

import argparse
import base64
import json
import sys
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from functools import cache
from pathlib import Path

import numpy as np
import shapely
import trimesh
from scipy.interpolate import CubicSpline

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "experiments"), str(ROOT / "web" / "scripts")]
import snap_link_geometry  # noqa: E402
import step_parts  # noqa: E402

LINK_STEP = ROOT / "models" / "3DP_Link_Ver_MF_DESIGN_Version_1JAN2027.step"
PRINT_STEP = ROOT / "models" / "3DP_Link_Ver_MF_Print_Version_1JAN2027.step"
SNAP_PARTS = ROOT / "web/src/print/snap/parts.json"
PRINT_IMG, PAGES_IMG = ROOT / "web/src/print/img", ROOT / "web/src/pages/img"

# The chain (data/chain-snap.yaml), mm.
PITCH, HALF_WIDTH = 13.0, 4.39
RIM_FOOT = 12.65                # the rim, printed in white, is what is above this

# ---- the parts -----------------------------------------------------------------------------------------------------

BLACK, WHITE, WOOD = 0, 1, 2
CREASE = np.radians(12)         # faces that meet at more than this have an edge between them


@dataclass
class Solid:
    """A part ready to draw: its triangles, their corners' normals, what each is made of, and its edges."""
    corners: np.ndarray         # (n, 3, 3)
    normals: np.ndarray         # (n, 3, 3)
    stuff: np.ndarray           # (n,)
    edges: np.ndarray           # (m, 2, 3)
    edge_stuff: np.ndarray      # (m,)

    def at(self, heading: float = 0.0, x: float = 0.0, y: float = 0.0) -> Solid:
        """Turned by `heading` degrees about the z axis, then moved."""
        c, s = np.cos(np.radians(heading)), np.sin(np.radians(heading))
        turn, by = np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]), [x, y, 0]
        return Solid(self.corners @ turn + by, self.normals @ turn, self.stuff, self.edges @ turn + by, self.edge_stuff)


def solid(mesh: trimesh.Trimesh, stuff: Callable[[np.ndarray], np.ndarray], crease: float = CREASE) -> Solid:
    """`stuff`: what the points at these heights are made of."""
    smooth = trimesh.graph.smooth_shade(mesh, angle=crease)
    sharp = mesh.face_adjacency_angles > crease
    edges = mesh.vertices[mesh.face_adjacency_edges[sharp]]
    of = stuff(mesh.triangles_center[:, 2])
    return Solid(smooth.triangles.view(np.ndarray), smooth.vertex_normals[smooth.faces], stuff(smooth.triangles_center[:, 2]),
                 edges, of[mesh.face_adjacency[sharp]].max(1))


def chain_solid(mesh: trimesh.Trimesh, crease: float = CREASE) -> Solid:
    # Cut at the color change: the start link's tube runs through it without an edge.
    low, high = (trimesh.intersections.slice_mesh_plane(mesh, [0, 0, up], [0, 0, RIM_FOOT]) for up in (-1, 1))
    mesh = trimesh.util.concatenate([low, high])
    mesh.merge_vertices()
    return solid(mesh, lambda z: np.where(z > RIM_FOOT + 0.01, WHITE, BLACK), crease)


@cache
def parts() -> dict[str, Solid]:
    return {name: chain_solid(mesh) for name, mesh in part_meshes(0.005, 0.08).items()}


def part_meshes(sag_mm: float, step_rad: float) -> dict[str, trimesh.Trimesh]:
    """The link, the start link and the end pin: pin axis on the origin, the sleeve at (-PITCH, 0), foot on the table.
    How finely: snap_link_geometry.load."""
    def load(step: Path) -> trimesh.Trimesh:
        return snap_link_geometry.load(step, sag_mm, step_rad)

    source = step_parts.StepParts(PRINT_STEP.read_text(encoding="ascii"))
    alone = {}
    with tempfile.TemporaryDirectory() as d:
        for name in (step_parts.START, step_parts.END):
            file = Path(d) / "part.step"
            file.write_text(source.write([(name, 0, 0)], name), encoding="ascii")
            alone[name] = load(file)
    return {"link": snap_link_geometry.place(load(LINK_STEP)),
            "start": snap_link_geometry.place(alone[step_parts.START]), "end": alone[step_parts.END]}


# ---- the scenes ----------------------------------------------------------------------------------------------------

HEADING = -28.0                 # the parts, turned so that the pin is nearer the eye than the sleeve
# The snap. A link goes on folded back, its pin ahead of it into the opening of the hook: turned SNAP_IN degrees from a
# straight chain the least of the hook is in the way (snap_link_geometry.py; the owner's photos show the same). The joint
# stops at 127 degrees, so the two are still folded when they have snapped.
SNAP_IN, SNAPPED = -135.0, -125.0
SNAP_HEADING = 200.0            # the link pushed in: from the right and a little towards the eye, so that its head hides no hook
SNAP_AWAY = 13.0                # before: how far its pin is from its place in the hook, mm

# The chain along a molding's S: each link's heading, from the end pin on the left to the start link on the right.
S_HEADINGS = (34.2, 26.6, -17.2, -55.8, -56.4, -32.7, -2.2, 26.6, 51.6, 63.7, 40.5, 11.2)
BOARD_MM = 20.0                 # the molding's height on the table
BOARD_DEEP, BOARD_PAST = 25.0, 6.0      # how far it goes back from the furthest pin, and past the end pins


def s_pins() -> np.ndarray:
    a = np.radians(S_HEADINGS)
    return np.vstack([[0, 0], np.cumsum(PITCH * np.c_[np.cos(a), np.sin(a)], 0)])


def chain() -> list[Solid]:
    pins, p = s_pins(), parts()
    last = len(S_HEADINGS) - 1
    return [p["end"].at(S_HEADINGS[0], *pins[0]),
            *(p["start" if j == last else "link"].at(h, *pins[j + 1]) for j, h in enumerate(S_HEADINGS))]


def molding_outline() -> shapely.Polygon:
    """The molding from above. Its face touches every sleeve and head: it runs through each pin's contact, half a width
    from the pin along the bisector of its two links (splinelink/contact.py)."""
    pins, a = s_pins(), np.radians(S_HEADINGS)
    at_pin = np.r_[a[0], (a[:-1] + a[1:]) / 2, a[-1]]
    face = pins + HALF_WIDTH * np.c_[-np.sin(at_pin), np.cos(at_pin)]
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(face, axis=0).T))]
    curve = CubicSpline(along, face, bc_type=((1, (np.cos(a[0]), np.sin(a[0]))), (1, (np.cos(a[-1]), np.sin(a[-1])))))
    line = curve(np.linspace(0, along[-1], 600))
    x0, x1, back = pins[0, 0] - BOARD_PAST, pins[-1, 0] + BOARD_PAST, pins[:, 1].max() + BOARD_DEEP

    def past(end: np.ndarray, slope: float, x: float) -> np.ndarray:
        """On from an end of the curve as far as x, at half the slope by then."""
        t, w = np.linspace(0, 1, 40)[1:, None], x - end[0]
        return np.c_[end[0] + w * t, end[1] + slope * w * (t - t**2 / 4)]

    left, right = past(line[0], np.tan(a[0]), x0)[::-1], past(line[-1], np.tan(a[-1]), x1)
    return shapely.Polygon([*left, *line, *right, (x1, back), (x0, back)])


def molding() -> Solid:
    return solid(trimesh.creation.extrude_polygon(molding_outline(), BOARD_MM), lambda z: np.full(len(z), WOOD))


def ahead(heading: float, far: float) -> np.ndarray:
    return far * np.array([np.cos(np.radians(heading)), np.sin(np.radians(heading))])


def snap(turn: float, away: float) -> list[Solid]:
    """The link pushed in, its pin on the origin, and the link whose hook takes it: turned by `turn`, its hook `away` mm on."""
    link, other = parts()["link"], SNAP_HEADING + turn
    return [link.at(SNAP_HEADING), link.at(other, *(ahead(SNAP_HEADING, away) + ahead(other, PITCH)))]


def push() -> np.ndarray:
    """The arrow on the table beside the link pushed in, along it: its corners, mm."""
    along, across = ahead(SNAP_HEADING, 1), ahead(SNAP_HEADING + 90, 1)
    x = np.array([-16, -4.2, -4.2, 0, -4.2, -4.2, -16]) + 2.0
    y = np.array([-0.55, -0.55, -1.8, 0, 1.8, 0.55, 0.55]) + 9.0
    return x[:, None] * along + y[:, None] * across


@dataclass
class Picture:
    folder: Path
    scene: Callable[[], list[Solid]]
    up: float                   # how far above the table the eye is, degrees
    scale: float                # pixels to a mm
    key: tuple[float, float, float] = (-0.62, 0.16, 1.0)       # towards the main light: from the left, a little behind
    shadow: bool = True         # on the table, and the main light's on the parts
    arrow: Callable[[], np.ndarray] | None = None       # drawn flat on the table, under the parts


PICTURES = {
    "p-start": Picture(PRINT_IMG, lambda: [parts()["start"].at(HEADING)], 32, 26),
    "p-link": Picture(PRINT_IMG, lambda: [parts()["link"].at(HEADING)], 32, 26),
    "p-end": Picture(PRINT_IMG, lambda: [parts()["end"].at(HEADING)], 32, 26),
    # Level with the table, and nothing round it: /print/ draws the bed and the color change on it to scale.
    "side": Picture(PRINT_IMG, lambda: [parts()["link"]], 0, 52, key=(-0.7, -1.0, 0.8), shadow=False),
    "snap-a": Picture(PRINT_IMG, lambda: snap(SNAP_IN, SNAP_AWAY), 50, 18, arrow=push),
    "snap-b": Picture(PRINT_IMG, lambda: snap(SNAPPED, 0), 50, 18),
    "flat": Picture(PAGES_IMG, chain, 46, 11),
    # From higher up and not from behind, or the molding would shade the white rims.
    "wrap": Picture(PAGES_IMG, lambda: [molding(), *chain()], 46, 11, key=(-0.5, -0.02, 1.0)),
}
INK = 21                        # the arrow, as the words on the pages' pictures
# Side by side on /print/, at one height on a wide screen: all as tall as the tallest, so that the parts are at one scale.
SAME_HEIGHT = (("p-start", "p-link", "p-end"), ("snap-a", "snap-b"))

# ---- the light -----------------------------------------------------------------------------------------------------

KEY_WIDE, KEY_RAYS, SKY_RAYS = np.radians(8), 27, 54          # as in web/src/print/snap/draw.ts
CELL = 0.2                                  # the shadow maps' cells, mm


def _spiral(n: int) -> tuple[np.ndarray, np.ndarray]:
    """n points evenly over a disc: (radius 0 to 1, angle)."""
    k = np.arange(n) + 0.5
    return np.sqrt(k / n), k * np.pi * (3 - np.sqrt(5))


def _toward(axis: np.ndarray) -> np.ndarray:
    """A frame (rows) whose last axis is `axis`."""
    z = axis / np.linalg.norm(axis)
    x = np.cross([0.0, 1.0, 0.0] if abs(z[1]) < 0.9 else [1.0, 0.0, 0.0], z)
    x /= np.linalg.norm(x)
    return np.array([x, np.cross(z, x), z])


def lights(toward: tuple[float, float, float]) -> tuple[np.ndarray, np.ndarray]:
    """(the main light's directions, the sky's): the sky's lie as thick as a level surface is lit from them."""
    r, t = _spiral(KEY_RAYS)
    r = r * np.tan(KEY_WIDE)
    key = np.c_[r * np.cos(t), r * np.sin(t), np.ones_like(r)] @ _toward(np.array(toward))
    r, t = _spiral(SKY_RAYS)
    r *= 0.97                               # none along the table
    key /= np.linalg.norm(key, axis=1)[:, None]
    return key.astype(np.float32), np.c_[r * np.cos(t), r * np.sin(t), np.sqrt(1 - r**2)].astype(np.float32)


class Shade:
    """Which points of a scene a light reaches: for each direction, how near the light the scene comes in every cell."""

    def __init__(self, corners: np.ndarray):
        area = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) / 2
        rng = np.random.default_rng(0)
        n = int(area.sum() * 4 / CELL**2)
        i = np.searchsorted(np.cumsum(area) / area.sum(), rng.random(n)).clip(0, len(area) - 1)
        u, v = rng.random((2, n, 1))
        u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
        self.points = (corners[i, 0] * (1 - u - v) + corners[i, 1] * u + corners[i, 2] * v).astype(np.float32)
        self.maps: dict[bytes, tuple[np.ndarray, np.ndarray, np.ndarray]] = {}

    def map(self, direction: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """(the light's frame, the first cell's corner, how near the light the scene comes in each cell)"""
        if (key := direction.tobytes()) not in self.maps:
            frame = _toward(direction).astype(np.float32)
            p = self.points @ frame.T
            lo = p[:, :2].min(0)
            cell = ((p[:, :2] - lo) / CELL).astype(np.int32)
            near = np.full(cell.max(0) + 1, -np.inf, np.float32)
            np.maximum.at(near.reshape(-1), cell[:, 0] * near.shape[1] + cell[:, 1], p[:, 2])
            self.maps[key] = frame, lo, near
        return self.maps[key]

    def lit(self, at: np.ndarray, direction: np.ndarray, slack: float = 0.12) -> np.ndarray:
        frame, lo, near = self.map(direction)
        q = at @ frame.T
        cell = np.floor((q[:, :2] - lo) / CELL).astype(np.int32)
        inside = (cell >= 0).all(1) & (cell < near.shape).all(1)
        out = np.ones(len(at), bool)
        cell = cell[inside]
        out[inside] = near[cell[:, 0], cell[:, 1]] <= q[inside, 2] + slack
        return out


# ---- the moving picture's parts ------------------------------------------------------------------------------------

def snap_parts() -> dict[str, dict[str, str]]:
    """The three parts for web/src/print/snap/draw.ts, each array little-endian, in base64: `xyz` in 0.5 micrometers
    (uint16, from the corner at (-20, -10, 0) mm), `normal` (int8) and how much of the sky each corner sees, `sky` (uint8),
    the triangles' `corners` (uint16), the `edges`' ends (uint16, as xyz), and a coarse hull for the shadow, `shadow`
    (uint16, three corners a triangle, as xyz)."""
    def packed(a: np.ndarray, kind: str) -> str:
        return base64.b64encode(np.ascontiguousarray(a).astype(kind).tobytes()).decode()

    def at(p: np.ndarray) -> np.ndarray:
        return np.round((p + [20, 10, 0]) * 2000)

    # As coarse as the picture bears: the shallowest edge of the parts is 16.7 degrees, so a facet may turn 14.
    fine, coarse = part_meshes(0.05, 0.245), part_meshes(0.3, 1.2)
    _, sky = lights((0.0, 0.0, 1.0))
    out = {}
    for name, mesh in fine.items():
        part = chain_solid(mesh, np.radians(15))
        corners, normals = part.corners.reshape(-1, 3), part.normals.reshape(-1, 3)
        normals = normals / np.linalg.norm(normals, axis=1)[:, None]
        # A corner once for each way it faces.
        _, first, index = np.unique(np.c_[at(corners), np.round(normals * 50)], axis=0, return_index=True, return_inverse=True)
        point, normal = corners[first], normals[first]
        shade, p = Shade(part.corners), (point + 0.15 * normal).astype(np.float32)
        seen = sum((normal @ d).clip(0) / d[2] * shade.lit(p, d) for d in sky) / len(sky)
        out[name] = {"xyz": packed(at(point), "<u2"), "normal": packed(np.round(normal * 127), "i1"),
                     "sky": packed(np.round(seen.clip(0, 1) * 255), "u1"), "corners": packed(index, "<u2"),
                     "edges": packed(at(part.edges), "<u2"), "shadow": packed(at(coarse[name].triangles.reshape(-1, 3)), "<u2")}
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, default=SNAP_PARTS.parent, help="the folder for parts.json, if not the site's")
    a = ap.parse_args()
    path = a.out / SNAP_PARTS.name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(snap_parts(), indent=1) + "\n", encoding="utf-8")
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
