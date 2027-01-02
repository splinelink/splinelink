"""The print page's 3MF files, made from the one exported with the print version (npm run assets, assets.py).

The 3MF in models/ holds the meshes of one start link, one link and one end pin. /print/ offers the default chain's 13
parts on one plate, its main download, and each part alone. A 3MF names each part's mesh once and lists the copies, each
with its place, so the plate is no larger than the three parts.

A 3MF is a zip with an XML file in it. Meshes are closed however the slicer reads them, where a STEP file is meshed again
by each slicer (step_parts.py tells of a link that came out with holes).

    uv run python web/scripts/print_3mf.py EXPORT.3mf EXPORT.step models/NAME.3mf    # a new export, for models/

writes the three parts straight, level and apart. The turn comes from the STEP export of the same parts, in the same
places. Standard library only, as CI builds the site without a CAD kernel, and the same input gives the same bytes.
"""
from __future__ import annotations

import io
import math
import sys
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass
from pathlib import Path

from step_parts import END, LINK, PRODUCT, START, STEP_X_MM, STEP_Y_MM, Copy, StepParts, plate

CORE = "{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}"
TYPES = ('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
         '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
         '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n')
RELS = ('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n')

Point = tuple[float, float, float]


@dataclass(frozen=True)
class Mesh:
    points: list[Point]
    triangles: list[tuple[int, int, int]]

    def moved(self, turn: float, x: float, y: float, z: float) -> Mesh:
        """Less (x, y, z), then turned by `turn` degrees about the z axis, to a ten-thousandth of a mm."""
        c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        return Mesh([(round(c * (px - x) - s * (py - y), 4) + 0.0, round(s * (px - x) + c * (py - y), 4) + 0.0, round(pz - z, 4) + 0.0)
                     for px, py, pz in self.points], self.triangles)

    def home(self) -> Mesh:
        """Its pin axis on the origin and its foot on z = 0, as it stands. The axis: the middle of the rim's top."""
        top = max(z for _, _, z in self.points)
        rim = {(x, y) for x, y, z in self.points if z > top - 1e-3}
        x, y = ((min(v) + max(v)) / 2 for v in zip(*rim))
        return self.moved(0, x, y, min(z for _, _, z in self.points))


def read(source: Path) -> dict[str, Mesh]:
    """Each part's mesh by its name, where the file has it."""
    with zipfile.ZipFile(source) as z:
        root = ET.fromstring(z.read("3D/3dmodel.model"))
    if root.get("unit", "millimeter") != "millimeter" or root.find(f".//{CORE}component") is not None:
        raise ValueError(f"{source.name}: expected plain meshes in millimeters")
    parts = {}
    for item in root.iter(f"{CORE}item"):
        o = next(o for o in root.iter(f"{CORE}object") if o.get("id") == item.get("objectid"))
        *turned, dx, dy, dz = map(float, item.get("transform", "1 0 0 0 1 0 0 0 1 0 0 0").split())
        if turned != [1, 0, 0, 0, 1, 0, 0, 0, 1]:
            raise ValueError(f"{source.name}: expected {o.get('name')!r} moved only, not turned")
        points = [tuple(float(v.get(k)) + d for k, d in zip("xyz", (dx, dy, dz))) for v in o.iter(f"{CORE}vertex")]
        parts[o.get("name")] = Mesh(points, [tuple(int(t.get(k)) for k in ("v1", "v2", "v3")) for t in o.iter(f"{CORE}triangle")])
    return parts


def write(dest: Path, parts: dict[str, Mesh], copies: list[Copy], title: str) -> None:
    """The copies, each a part's name and its place, in a file of this title."""
    used = [name for name in parts if any(name == c[0] for c in copies)]
    out = io.StringIO()
    out.write('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" '
              f'xmlns="{CORE[1:-1]}">\n<metadata name="Title">{title}</metadata>\n<resources>\n')
    for i, name in enumerate(used, 1):
        out.write(f'<object id="{i}" name="{name}" type="model"><mesh><vertices>\n')
        out.writelines(f'<vertex x="{x:g}" y="{y:g}" z="{z:g}"/>\n' for x, y, z in parts[name].points)
        out.write("</vertices><triangles>\n")
        out.writelines(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>\n' for a, b, c in parts[name].triangles)
        out.write("</triangles></mesh></object>\n")
    out.write("</resources>\n<build>\n")
    out.writelines(f'<item objectid="{used.index(name) + 1}" transform="1 0 0 0 1 0 0 0 1 {x:g} {y:g} 0"/>\n' for name, x, y in copies)
    out.write("</build>\n</model>\n")
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in (("[Content_Types].xml", TYPES), ("_rels/.rels", RELS), ("3D/3dmodel.model", out.getvalue())):
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            info.external_attr, info.compress_type = 0o644 << 16, zipfile.ZIP_DEFLATED
            z.writestr(info, text.encode())


def write_parts(source: Path, dest: Path, pins: int) -> list[tuple[str, str]]:
    """The plate of `pins` and each part alone, written in dest: (file, what it is)."""
    parts = {name: mesh.home() for name, mesh in read(source).items()}
    files = []
    for end, title, copies, what in (
            (f"{pins}_pins", f"{pins}-pin chain", plate(pins), f"The default chain on one plate: the start link, {pins - 2} links and the end pin"),
            ("start_link", "Start link", [(START, 0, 0)], "The start link alone: one to a chain"),
            ("link", "Link", [(LINK, 0, 0)], "The link alone: as many as the chain needs"),
            ("end_pin", "End pin", [(END, 0, 0)], "The end pin alone: one to a chain")):
        files.append((f"{source.stem}_{end}.3mf", what))
        write(dest / files[-1][0], parts, copies, title)
    return files


def main() -> None:
    if len(sys.argv) != 4:
        raise SystemExit("usage: print_3mf.py EXPORT.3mf EXPORT.step models/NAME.3mf")
    export, step, dest = map(Path, sys.argv[1:])
    homes = StepParts(step.read_text(encoding="ascii")).homes
    parts = {}
    for name, mesh in read(export).items():
        parts[name] = mesh.moved(*homes[name])
        off = max(abs(a - b) for p, q in zip(parts[name].points, parts[name].home().points) for a, b in zip(p, q))
        if off > 0.01:
            raise SystemExit(f"{name} is {off:.3f} mm from where {step.name} has it: export both from the same design")
    write(dest, parts, [(START, 0, 0), (LINK, 0, -STEP_Y_MM), (END, STEP_X_MM / 2, 0)], PRODUCT.strip("'"))


if __name__ == "__main__":
    main()
