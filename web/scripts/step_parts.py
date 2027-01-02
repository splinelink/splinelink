"""The chain's three parts out of the STEP file they are exported in: one start link, one link and one end pin.

It straightens a new export for models/, gives the renders each part alone (experiments/site_renders.py), and says how
a chain is laid out to print (print_3mf.py, which makes the print page's files).

A STEP file is text: numbered entities that name each other. A part's file is the source's with the other solids'
entities left out; a copy's entities are renumbered, with every point moved to the copy's place. No geometry is worked
out again, so each part is the design's own: only moved, and turned if the source has it turned.

Each part is brought home first: its pin axis on the origin, its arm along x with the sleeve on the -x side, its foot
on z = 0, whatever its place in the source. Then its points are rounded to a millionth of a mm and its directions to
twelve places. That matters: Fusion wrote the link of 2027-01-01 turned by 125 degrees, with circles 0.0000001 mm off
the axis of the cones they bound, and OpenCascade, with which slicers read STEP files, then left four of its faces out
(docs/web-build-log.md, 2027-01-02).

    uv run python web/scripts/step_parts.py EXPORT.step models/NAME.step    # a new export of the three parts, for models/

writes the three parts at home and apart. Standard library only, as print_3mf.py.
"""
from __future__ import annotations

import math
import re
import sys
from pathlib import Path

# The source's solids, by the names they have in it.
START, LINK, END = "Start Link", "Main Link Deskew", "End Pin"
PRODUCT = "'3DP Link Ver MF'"     # what a slicer calls the object

# The plate: copies this far apart, pin to pin. A link is 21.8 x 8.8 mm from above, so 6 mm between parts.
COLUMNS = 3
STEP_X_MM, STEP_Y_MM = 28.0, 15.0

_ENTITY = re.compile(r"#(\d+)\s*=\s*(.*?);\s*(?=#\d+\s*=|\Z)", re.S)
_REF = re.compile(r"#(\d+)")
_XYZ = re.compile(r"(CARTESIAN_POINT|DIRECTION)(\('[^']*',\()([^)]*)(\)\))")
RIM_RADIUS_MM = 4.395             # the rim's outside, round the pin axis

Copy = tuple[str, float, float]   # a solid's name, and how far to move it in x and y (mm)


class StepParts:
    """A STEP file of several solids, to write some of them, each as often as wanted."""

    def __init__(self, text: str):
        start = text.index("DATA;") + len("DATA;")
        end = text.rindex("ENDSEC;")
        self.head, self.tail = text[:start], text[end:]
        self.entities = {int(n): body for n, body in _ENTITY.findall(text[start:end].strip())}
        self.solids = {re.match(r"MANIFOLD_SOLID_BREP\('([^']*)'", body)[1]: n
                       for n, body in self.entities.items() if body.startswith("MANIFOLD_SOLID_BREP(")}
        self.parts = {name: self._reach(n) for name, n in self.solids.items()}
        # Each solid's colour entity, and the two lists that name every solid.
        self.styles = {name: self._one(rf"STYLED_ITEM\(.*#{n}\)\Z") for name, n in self.solids.items()}
        self.homes = {name: self._home(name) for name in self.solids}
        self.lists = [self._one(r"ADVANCED_BREP_SHAPE_REPRESENTATION\("),
                      self._one(r"MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION\(")]

    def _one(self, pattern: str) -> int:
        found = [n for n, body in self.entities.items() if re.match(pattern, body, re.S)]
        if len(found) != 1:
            raise ValueError(f"expected one entity like {pattern} in the STEP file, found {len(found)}")
        return found[0]

    def _reach(self, root: int) -> set[int]:
        """The entity and every entity it names, directly or not."""
        seen: set[int] = set()
        todo = [root]
        while todo:
            n = todo.pop()
            if n not in seen:
                seen.add(n)
                todo += map(int, _REF.findall(self.entities[n]))
        return seen

    def _xyz(self, n: int) -> tuple[float, ...]:
        return tuple(map(float, _XYZ.search(self.entities[n])[3].split(",")))

    def _home(self, part: str) -> tuple[float, float, float, float]:
        """What brings the part home: how far to turn it about its pin axis (degrees), and where that axis and its foot are."""
        def placed(kind: str) -> list[tuple[tuple[float, ...], tuple[float, ...], list[str]]]:
            """Each surface of a kind: its place, its axis and its numbers."""
            out = []
            for n in self.parts[part]:
                if m := re.match(rf"{kind}\('[^']*',#(\d+)(.*)\)\Z", self.entities[n], re.S):
                    at, axis = map(int, _REF.findall(self.entities[int(m[1])])[:2])
                    out.append((self._xyz(at), self._xyz(axis), m[2].strip(",\n ").split(",")))
            return out

        pins = {tuple(round(v, 4) for v in at[:2]): at for at, _, (r, *_) in placed("CYLINDRICAL_SURFACE")
                if abs(float(r) - RIM_RADIUS_MM) < 1e-6}
        if len(pins) != 1:
            raise ValueError(f"expected one pin axis in {part!r}, inside a rim of radius {RIM_RADIUS_MM} mm, found {len(pins)}")
        x, y, _ = next(iter(pins.values()))
        corners = [self._xyz(int(_REF.search(self.entities[n])[1])) for n in self.parts[part] if self.entities[n].startswith("VERTEX_POINT")]
        # The arm's two sides are the only upright planes; the end pin has no arm.
        sides = {round(math.degrees(math.atan2(-a[0], a[1])) % 180, 6) % 180 for _, a, _ in placed("PLANE") if abs(a[2]) < 1e-9}
        if len(sides) > 1:
            raise ValueError(f"expected the arm's two sides to be the only upright planes in {part!r}, found them at {sorted(sides)} degrees")
        if not sides:
            return 0.0, x, y, min(z for _, _, z in corners)
        along = sides.pop()
        c, s = math.cos(math.radians(along)), math.sin(math.radians(along))
        if sum((px - x) * c + (py - y) * s for px, py, _ in corners) > 1e-3 * len(corners):
            along += 180                                                        # the sleeve goes on the -x side
        return -along, x, y, min(z for _, _, z in corners)

    def write(self, copies: list[Copy], name: str) -> str:
        """The file with these copies of the solids and nothing else of them; `name`: the object's."""
        own = set().union(*self.parts.values(), self.styles.values(), self.lists)
        out = {n: body for n, body in self.entities.items() if n not in own}    # units, colour, product
        free = max(self.entities) + 1
        solids, styles = [], []
        for part, dx, dy in copies:
            ids = sorted(self.parts[part])
            new = {n: free + i for i, n in enumerate(ids)}
            style = free + len(ids)
            free = style + 1

            def renumber(body: str, new: dict[int, int] = new) -> str:
                return _REF.sub(lambda m: f"#{new.get(int(m[1]), int(m[1]))}", body)

            for n in ids:
                out[new[n]] = _move(renumber(self.entities[n]), self.homes[part], dx, dy)
            out[style] = renumber(self.entities[self.styles[part]])
            solids.append(new[self.solids[part]])
            styles.append(style)
        for n, items in zip(self.lists, (solids, styles)):
            listed = ",".join(f"#{i}" for i in items)
            out[n] = re.sub(r"\('([^']*)',\(.*?\)", lambda m, listed=listed: f"('{m[1]}',({listed})", self.entities[n], count=1, flags=re.S)
        data = "\n".join(f"#{n}={out[n]};" for n in sorted(out))
        return f"{self.head}\n{data}\n{self.tail}".replace(PRODUCT, f"'{name}'")


def _move(body: str, home: tuple[float, float, float, float], dx: float, dy: float) -> str:
    """A point or a direction brought home, and a point moved on by dx, dy; any other entity as it is."""
    turn, x0, y0, z0 = home
    c, s = _cos_sin(turn)

    def moved(m: re.Match) -> str:
        x, y, z = map(float, m[3].split(","))
        if m[1] == "DIRECTION":
            new = [round(v, 12) for v in (c * x - s * y, s * x + c * y, z)]
        else:
            x, y = x - x0, y - y0
            new = [round(v, 6) for v in (c * x - s * y + dx, s * x + c * y + dy, z - z0)]
        return f"{m[1]}{m[2]}{','.join(map(_real, new))}{m[4]}"
    return _XYZ.sub(moved, body)


def _cos_sin(degrees: float) -> tuple[float, float]:
    """Exact at the quarter turns."""
    quarter = {0: (1.0, 0.0), 90: (0.0, 1.0), 180: (-1.0, 0.0), 270: (0.0, -1.0)}
    return quarter.get(degrees % 360) or (math.cos(math.radians(degrees)), math.sin(math.radians(degrees)))


def _real(value: float) -> str:
    """A number as STEP asks for it: with a point, and a capital E ("28.0", "1.E-07")."""
    digits, e, exponent = repr(value + 0.0).upper().partition("E")              # + 0.0: never -0.0
    return f"{digits if '.' in digits else digits + '.'}{e}{exponent}"


def plate(pins: int) -> list[Copy]:
    """A chain of `pins` laid out to print: the start link, the links, the end pin, in rows."""
    names = [START, *[LINK] * (pins - 2), END]
    return [(name, i % COLUMNS * STEP_X_MM, -(i // COLUMNS) * STEP_Y_MM) for i, name in enumerate(names)]


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: step_parts.py EXPORT.step models/NAME.step")
    source, dest = map(Path, sys.argv[1:])
    step = StepParts(source.read_text(encoding="ascii"))
    for name, (turn, x, y, z) in step.homes.items():
        print(f"{name}: pin axis at ({x:.4f}, {y:.4f}), foot at {z:.4f}, turned {-turn:g} degrees")
    apart = [(START, 0, 0), (LINK, 0, -STEP_Y_MM), (END, STEP_X_MM / 2, 0)]
    dest.write_text(step.write(apart, PRODUCT.strip("'")), encoding="ascii", newline="\n")


if __name__ == "__main__":
    main()
