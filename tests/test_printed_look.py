"""The printed look (experiments/printed_look/beads.py): the beads lie where the G-code puts them, as each slicer words it."""
import importlib.util
import struct
import sys
import zipfile
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).parent.parent
# A 4 mm line, a quarter turn of 1 mm radius, another line; then sparse infill and a skirt, which are not drawn.
PRUSA = """M83
;TYPE:Skirt
G1 X50 Y50 Z.2 F9000
G1 X60 Y50 E1
;TYPE:External perimeter
;WIDTH:0.45
;HEIGHT:0.2
G1 X0 Y0 F9000
G1 X4 Y0 E.1
G3 X5 Y1 I0 J1 E.04
G1 X5 Y5 E.1
G1 E-.8
;TYPE:Internal infill
G1 X0 Y3 F9000
G1 X4 Y3 E.1
"""


@pytest.fixture(scope="module")
def beads():
    spec = importlib.util.spec_from_file_location("beads", ROOT / "experiments" / "printed_look" / "beads.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module         # its dataclass looks itself up
    spec.loader.exec_module(module)
    return module


def test_a_bead_is_where_the_path_is_and_as_wide(beads):
    mesh = beads.sweep(beads.read(PRUSA))
    assert mesh["v"].min(0) == pytest.approx([-0.225, -0.225, 0], abs=0.01)
    assert mesh["v"].max(0) == pytest.approx([5.225, 5.225, 0.2], abs=0.01)
    assert not mesh["white"].any()


def test_a_long_line_into_a_curve_stays_straight(beads):
    wall = beads.read(PRUSA)[0]
    xy, _ = beads.rounded(wall.xy, wall.width, False)
    assert np.abs(xy[xy[:, 0] < 4, 1]).max(initial=0) < 1e-9
    turn = xy[(xy[:, 0] > 4) & (xy[:, 1] < 1)]
    assert np.hypot(*(turn - [4, 1]).T) == pytest.approx(1, abs=0.01)


def test_bambu_s_words_and_its_file_give_the_same_beads(beads, tmp_path):
    bambu = PRUSA.replace(";TYPE:", "; FEATURE: ").replace(";WIDTH:", "; LINE_WIDTH: ").replace(";HEIGHT:", "; LAYER_HEIGHT: ")
    file = tmp_path / "plate.gcode.3mf"
    with zipfile.ZipFile(file, "w") as z:
        z.writestr("Metadata/plate_1.gcode", bambu)
    ours, theirs = beads.sweep(beads.read(PRUSA)), beads.sweep(beads.read(beads.gcode(file)))
    assert np.array_equal(ours["v"], theirs["v"])


def test_a_project_that_is_not_sliced_says_so(beads, tmp_path):
    file = tmp_path / "project.3mf"
    with zipfile.ZipFile(file, "w") as z:
        z.writestr("3D/3dmodel.model", "")
    with pytest.raises(ValueError, match="Slice the plate"):
        beads.gcode(file)


def test_prusa_s_binary_file_gives_the_same_beads(beads, tmp_path):
    """Heatshrink and MeatPack undone, the spaces gone: a line said twice is a copy of the first."""
    text = PRUSA.replace("G1 X50 Y50 Z.2 F9000\n", "G1 X50 Y50 Z.2 F9000\n" * 2)
    codes = {c: i for i, c in enumerate("0123456789.E\nGX")}
    packed = bytearray(b"\xff\xff\xfb\xff\xff\xf7")          # on, without spaces
    for line in text.splitlines(keepends=True):
        line = line if line.startswith(";") else line.replace(" ", "")
        for a, b in zip(line[::2], line[1::2] + ("\n" if len(line) % 2 else ""), strict=True):
            packed.append(codes.get(a, 15) | codes.get(b, 15) << 4)
            packed += bytes(ord(c) for c in (a, b) if c not in codes)
    bits, at = "", 0
    while at < len(packed):
        back = packed.rfind(packed[at:at + 8], 0, at) if at + 8 <= len(packed) else -1
        bits += f"1{packed[at]:08b}" if back < 0 else f"0{at - back - 1:012b}{7:04b}"
        at += 1 if back < 0 else 8
    assert len(bits) < 8 * len(packed), "nothing was copied, so copies aren't tested"
    data = int(bits.ljust(-(-len(bits) // 8) * 8, "0"), 2).to_bytes(-(-len(bits) // 8), "big")
    file = tmp_path / "plate.bgcode"
    file.write_bytes(b"GCDE" + struct.pack("<IH", 1, 1) + struct.pack("<HHIIH", 1, 3, len(packed), len(data), 2) + data + bytes(4))
    ours, theirs = beads.sweep(beads.read(PRUSA)), beads.sweep(beads.read(beads.gcode(file)))
    assert np.array_equal(ours["v"], theirs["v"])


def test_what_is_printed_after_the_color_change_is_white(beads):
    second = PRUSA.replace("Z.2", "Z.4").replace(";TYPE:Skirt", "M600\n;TYPE:Skirt")
    whole = beads.read(PRUSA + second)
    assert [b.white for b in whole if b.kind == "External perimeter"] == [False, True]
