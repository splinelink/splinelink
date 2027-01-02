"""The chain's three parts as STLs for render.py, from the print version in models/.

    uv run --no-project --python 3.12 --with cadquery-ocp python experiments/demo_video/meshes.py OUT
"""
import sys
import tempfile
from pathlib import Path

from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.STEPControl import STEPControl_Reader
from OCP.StlAPI import StlAPI_Writer

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "web" / "scripts"))
from step_parts import END, LINK, START, StepParts  # noqa: E402

source = StepParts((ROOT / "models" / "3DP_Link_Ver_MF_Print_Version_1JAN2027.step").read_text(encoding="ascii"))
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
for name, part in (("link", LINK), ("start", START), ("end", END)):
    with tempfile.TemporaryDirectory() as d:
        step = Path(d) / "part.step"
        step.write_text(source.write([(part, 0, 0)], part), encoding="ascii")
        r = STEPControl_Reader()
        r.ReadFile(str(step))
    r.TransferRoots()
    shape = r.OneShape()
    BRepMesh_IncrementalMesh(shape, 0.02, False, 0.2, True)
    w = StlAPI_Writer()
    w.ASCIIMode = False
    w.Write(shape, str(out / f"{name}.stl"))
