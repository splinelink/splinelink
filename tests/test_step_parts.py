"""The chain's parts out of an export (web/scripts/step_parts.py), and the print page's 3MF files made from them
(web/scripts/print_3mf.py): each holds the parts it says and nothing else, straight, level, and apart on the plate. That a
CAD kernel meshes the STEP files without holes was checked by hand (docs/web-build-log.md, 2027-01-02)."""
import math
import re
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).parent.parent
SOURCE = ROOT / "models" / "3DP_Link_Ver_MF_Print_Version_1JAN2027.step"
SOURCE_3MF = SOURCE.with_suffix(".3mf")
LINK_MM = (21.8, 9.0)           # a link from above, its sleeve tilted for printing (docs/snap-chain.md)
SHORT = {"Start Link": "start_link", "Main Link Deskew": "link", "End Pin": "end_pin"}


@pytest.fixture(scope="module")
def scripts():
    sys.path.insert(0, str(ROOT / "web" / "scripts"))
    try:
        import print_3mf
        import step_parts
    finally:
        sys.path.pop(0)
    return step_parts, print_3mf


@pytest.fixture(scope="module")
def step(scripts):
    return scripts[0].StepParts(SOURCE.read_text(encoding="ascii"))


@pytest.fixture(scope="module")
def made(scripts, tmp_path_factory):
    """The print page's files, as {which: its path}."""
    out = tmp_path_factory.mktemp("models")
    files = scripts[1].write_parts(SOURCE_3MF, out, 13)
    return {name.removeprefix(f"{SOURCE.stem}_").removesuffix(".3mf"): out / name for name, _ in files}


def corners(step, part: str) -> np.ndarray:
    refs = [int(re.search(r"#(\d+)", step.entities[n])[1]) for n in sorted(step.parts[part]) if step.entities[n].startswith("VERTEX_POINT")]
    return np.array([step._xyz(n) for n in refs])


def items(print_3mf, path: Path) -> list[tuple[str, float, float]]:
    """The copies in a 3MF: each one's part and its place."""
    import xml.etree.ElementTree as ET
    import zipfile
    root, core = ET.fromstring(zipfile.ZipFile(path).read("3D/3dmodel.model")), print_3mf.CORE
    names = {o.get("id"): o.get("name") for o in root.iter(f"{core}object")}
    return [(names[i.get("objectid")], *map(float, i.get("transform").split()[9:11])) for i in root.iter(f"{core}item")]


def test_the_models_parts_are_straight_and_level(step):
    """Whatever way they were exported: a slicer puts what it opens on the bed as one, by its lowest point."""
    assert set(step.solids) == set(SHORT)
    for part, (turn, _, _, foot) in step.homes.items():
        assert (turn, foot) == (0, 0), part


def test_a_part_turned_and_moved_comes_home_as_it_was(scripts, step):
    """An export has its parts anywhere: turned by 125 degrees and lower than the others, in the one of 2027-01-01."""
    step_parts, _ = scripts
    c, s = math.cos(math.radians(125)), math.sin(math.radians(125))

    def away(m: re.Match) -> str:
        x, y, z = map(float, m[3].split(","))
        x, y, z = c * x - s * y, s * x + c * y, z
        if m[1] == "CARTESIAN_POINT":
            x, y, z = x - 6.3628, y + 4.4611, z + 1.9339
        return f"{m[1]}{m[2]}{x!r},{y!r},{z!r}{m[4]}"

    for part in step.solids:
        alone = step.write([(part, 0, 0)], part)
        turned = step_parts.StepParts(step_parts._XYZ.sub(away, alone))
        back = step_parts.StepParts(turned.write([(part, 0, 0)], part))
        if part != step_parts.END:                          # a lone pin looks the same from every side
            assert corners(back, part) == pytest.approx(corners(step_parts.StepParts(alone), part), abs=2e-6), part
        assert corners(back, part)[:, 2].min() == 0


def test_a_step_file_holds_its_copies_and_nothing_else(scripts, step):
    step_parts, _ = scripts
    text = step.write([("Start Link", 0, 0), ("Main Link Deskew", 0, -15), ("Main Link Deskew", 28, 0)], "three")
    lines = re.findall(r"^#(\d+)=(.*?);$", text, re.S | re.M)
    entities = {int(n): body for n, body in lines}
    assert len(entities) == len(lines), "an entity's number is used twice"
    assert {int(r) for body in entities.values() for r in re.findall(r"#(\d+)", body)} <= set(entities)
    assert text.count("MANIFOLD_SOLID_BREP") == text.count("STYLED_ITEM") == 3
    assert "End Pin" not in text


def test_a_number_is_written_as_step_asks(scripts):
    """A STEP real has a point, and a capital E: Python's own 1e-07 is neither."""
    real = re.compile(r"-?\d+\.\d*(E[+-]?\d+)?")
    assert [scripts[0]._real(v) for v in (28.0, 1e-7, -0.0)] == ["28.0", "1.E-07", "0.0"]
    for v in (-15.0, 3.445452, 1e22, -2.5e-12):
        text = scripts[0]._real(v)
        assert real.fullmatch(text) and float(text) == v


def test_each_3mf_holds_its_parts_and_nothing_else(scripts, made):
    _, print_3mf = scripts
    held = {name: [part for part, _, _ in items(print_3mf, path)] for name, path in made.items()}
    assert held == {"13_pins": ["Start Link", *["Main Link Deskew"] * 11, "End Pin"],
                    "start_link": ["Start Link"], "link": ["Main Link Deskew"], "end_pin": ["End Pin"]}
    for name, path in made.items():
        assert set(print_3mf.read(path)) == set(held[name])


def test_the_3mfs_parts_are_the_step_files_closed_and_level(scripts, step, made):
    import trimesh
    _, print_3mf = scripts
    for part, short in SHORT.items():
        mesh = print_3mf.read(made[short])[part]
        solid = trimesh.Trimesh(mesh.points, mesh.triangles)
        assert solid.is_watertight and solid.volume > 0, part
        assert solid.bounds[:, 2] == pytest.approx([0, 13.05], abs=1e-3), part
        # Every corner of the design is on the mesh: by a corner of it, whose circles have one every 0.38 mm.
        home = corners(step, part) - [step.homes[part][1], step.homes[part][2], 0]
        if part != "End Pin":                               # round, so it may be turned
            assert np.linalg.norm(home[:, None] - solid.vertices[None], axis=2).min(1).max() < 0.2, part


def test_the_plates_parts_are_apart(scripts, made):
    step_parts, print_3mf = scripts
    copies = items(print_3mf, made["13_pins"])
    assert copies == step_parts.plate(13)
    places = [c[1:] for c in copies]
    for i, a in enumerate(places):
        for b in places[:i]:
            assert max(abs(a[0] - b[0]) - LINK_MM[0], abs(a[1] - b[1]) - LINK_MM[1]) >= 5.9
    across = [max(p[k] for p in places) - min(p[k] for p in places) + LINK_MM[k] for k in (0, 1)]
    assert max(across) < 120                                # any printer's bed


def test_the_same_input_gives_the_same_bytes(scripts, made, tmp_path):
    scripts[1].write_parts(SOURCE_3MF, tmp_path, 13)
    for path in made.values():
        assert (tmp_path / path.name).read_bytes() == path.read_bytes()
