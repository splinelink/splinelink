"""The renders on /print/ and /buy/ (the scenes: experiments/site_renders.py, the drawing: experiments/printed_look/): the pages leave each the room it takes, the ones that
are read to scale are to scale, the chain in them could be the real one, and the links are shown the way they snap together. OpenCascade isn't needed here: the pictures
are read as committed. Two more are of the chain as it is printed (experiments/printed_look/to_site.py)."""
import base64
import gzip
import importlib.util
import json
import re
import sys
from pathlib import Path

import numpy as np
import pytest
import shapely
import trimesh
from PIL import Image

ROOT = Path(__file__).parent.parent
PAGES = [ROOT / "web" / "print" / "index.html", ROOT / "web" / "buy" / "index.html"]
LINK_MM = (21.79, 13.0)         # a link from the side (docs/snap-chain.md), printed: 65 layers of 0.2 mm
WHITE_FOOT = 12.6               # the first white layer, in which the color change at 12.65 mm falls
FIX = "make it again (web/README.md, Pictures)"


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module         # its dataclasses look themselves up
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def renders():
    return load("site_renders", ROOT / "experiments" / "site_renders.py")


def test_the_pages_show_every_render_and_leave_it_its_room(renders):
    shown = set()
    for page in PAGES:
        for tag in re.findall(r"<(?:img|image) [^>]*\.webp[^>]*>", page.read_text(encoding="utf-8")):
            path = (page.parent / re.search(r'(?:src|href)="([^"]+)"', tag)[1]).resolve()
            shown.add(path)
            if tag.startswith("<img"):
                size = tuple(int(re.search(rf'{k}="(\d+)"', tag)[1]) for k in ("width", "height"))
                assert size == Image.open(path).size, f"{page.parent.name}: the size given for {path.name} isn't the file's"
    printed = load("to_site", ROOT / "experiments" / "printed_look" / "to_site.py").PICTURES.values()
    assert shown == {(p.folder / f"{name}.webp").resolve() for name, p in renders.PICTURES.items()} | {path for path, _ in printed}


def test_the_side_view_is_the_link_and_nothing_round_it(renders):
    """/print/ draws the print bed and the height of the color change on it, to scale."""
    im = np.array(Image.open(renders.PRINT_IMG / "side.webp").convert("RGBA")).astype(int)
    h, w = im.shape[:2]
    assert (w / LINK_MM[0], h / LINK_MM[1]) == pytest.approx((renders.PICTURES["side"].scale,) * 2, rel=0.003), FIX
    head = im[:, w - round(4.4 / LINK_MM[0] * w)]                  # down through the head, by its pin
    white = np.flatnonzero((head[:, 3] > 200) & (head[:, :3].min(1) > 150))
    assert white.max() + 1 == pytest.approx((LINK_MM[1] - WHITE_FOOT) / LINK_MM[1] * h, abs=2), FIX


def test_pictures_side_by_side_are_as_tall_so_that_they_show_at_one_scale(renders):
    for group in renders.SAME_HEIGHT:
        assert len({Image.open(renders.PRINT_IMG / f"{n}.webp").height for n in group}) == 1, f"{group}: {FIX}"
        assert len({renders.PICTURES[n].scale for n in group}) == 1


def test_the_chain_is_13_pins_a_pitch_apart_and_touches_the_molding_at_each(renders):
    pins = renders.s_pins()
    assert len(pins) == 13
    assert np.hypot(*np.diff(pins, axis=0).T) == pytest.approx(13.0)
    face = renders.molding_outline()
    assert face.is_valid
    gaps = [face.distance(shapely.Point(p)) for p in pins]
    assert gaps == pytest.approx([renders.HALF_WIDTH] * 13, abs=0.03)


@pytest.fixture(scope="module")
def link():
    with gzip.open(ROOT / "models" / "snap-link.stl.gz") as f:
        return trimesh.load(f, file_type="stl")


def test_the_links_are_shown_the_way_they_snap_together(renders, link):
    """The pin goes into the hook's opening, its link straight behind it: at any other turn more of the hook is in its way."""
    geometry = renders.snap_link_geometry
    assert geometry.overlap(link, renders.SNAP_IN, renders.SNAP_AWAY) == 0
    assert geometry.overlap(link, renders.SNAPPED, 0) < 0.05           # mm3: they touch, no more
    shown = geometry.in_the_way(link, renders.SNAP_IN)
    others = {turn: geometry.in_the_way(link, turn) for turn in (0, renders.SNAP_IN - 15, renders.SNAP_IN + 15)}
    assert shown < 0.7 * min(others.values()), others
    assert shown < 0.8 * min(geometry.in_the_way(link, renders.SNAP_IN, off) for off in (-10, 10))
    # The arrow lies along the link that is pushed, from its hook towards its pin.
    corners = renders.push()
    way = corners[3] - (corners[0] + corners[-1]) / 2
    assert np.degrees(np.arctan2(way[1], way[0])) % 360 == pytest.approx(renders.SNAP_HEADING)


def test_nothing_passes_through_anything_in_the_moving_picture(renders, link):
    """/print/'s picture of the snap (web/src/print/snap/motion.ts): a straight link stops where its pin meets the hook,
    turns clear of it, and goes in at the turn that the renders show."""
    text = (ROOT / "web/src/print/snap/motion.ts").read_text(encoding="utf-8")
    meets, turns, folded, joined = (float(re.search(rf"\b{k}: ([\d.]+)", text[text.index("const SNAP"):])[1])
                                    for k in ("meets", "turns", "folded", "joined"))
    overlap = renders.snap_link_geometry.overlap
    assert folded == -renders.SNAP_IN
    assert overlap(link, 0, meets) == 0 < overlap(link, 0, meets - 0.5)
    assert max(overlap(link, -turn, turns) for turn in np.linspace(0, folded, 10)) == 0
    assert max(overlap(link, -turn, 0) for turn in np.linspace(0, joined, 10)) < 0.05       # mm3: they touch, no more


def test_the_moving_pictures_parts_are_the_models(link):
    parts = json.loads((ROOT / "web/src/print/snap/parts.json").read_text(encoding="utf-8"))

    def mesh(name: str) -> trimesh.Trimesh:
        xyz, corners = (np.frombuffer(base64.b64decode(parts[name][k]), "<u2") for k in ("xyz", "corners"))
        return trimesh.Trimesh(xyz.reshape(-1, 3) / 2000 - [20, 10, 0], corners.reshape(-1, 3))

    shown = mesh("link")
    assert shown.bounds == pytest.approx(link.bounds, abs=0.06), FIX
    assert shown.volume == pytest.approx(link.volume, rel=0.01), FIX
    # The start link is a tube: nothing stands on its pin axis.
    assert np.hypot(*mesh("start").vertices[:, :2].T).min() == pytest.approx(7.07 / 2, abs=0.06), FIX
