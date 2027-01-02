"""The chain's parts as print.ini prints them, from models/: sliced by PrusaSlicer, then made into beads (beads.py).

    sudo apt-get install prusa-slicer
    uv run python experiments/printed_look/slice.py --out out/design

The link is the design version, whose sleeve is straight; the start link and the end pin are the print version's, which
alone has them (docs/snap-chain.md)."""
from __future__ import annotations

import argparse
import gzip
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "web" / "scripts")]
import beads  # noqa: E402
import print_3mf  # noqa: E402

PRINT = ROOT / "models" / "3DP_Link_Ver_MF_Print_Version_1JAN2027.3mf"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", type=Path, default=ROOT / "out" / "design")
    a = ap.parse_args()
    if not shutil.which("prusa-slicer"):
        raise SystemExit("PrusaSlicer isn't installed: sudo apt-get install prusa-slicer")
    a.out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        folder = Path(d)
        print_3mf.write_parts(PRINT, folder, 13)
        (folder / "link.stl").write_bytes(gzip.decompress((ROOT / "models" / "snap-link.stl.gz").read_bytes()))
        for name, file in (("link", "link.stl"), ("start", f"{PRINT.stem}_start_link.3mf"), ("end", f"{PRINT.stem}_end_pin.3mf")):
            plate = folder / f"{name}.gcode"
            subprocess.run(["prusa-slicer", "--export-gcode", folder / file, "--load", HERE / "print.ini", "--center", "100,100",
                            "--output", plate], check=True, capture_output=True)
            found = beads.parts(beads.read(beads.gcode(plate)))
            if set(found) != {name}:
                raise RuntimeError(f"{file} came out as {', '.join(found) or 'nothing'}")
            mesh = beads.sweep(found[name])
            np.savez_compressed(a.out / f"{name}.npz", **mesh)
            lo, hi = mesh["v"].min(0), mesh["v"].max(0)
            print(f"{name}: {len(mesh['f'])} triangles, x {lo[0]:.2f} to {hi[0]:.2f}, y {lo[1]:.2f} to {hi[1]:.2f}, z to {hi[2]:.2f} mm")


if __name__ == "__main__":
    main()
