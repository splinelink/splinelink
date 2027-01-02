"""Pictures of the printed parts, in Blender's Cycles. Run by a Python 3.13 with the bpy wheel (about 1.1 GB):

    uv run --no-project --python 3.13 --with bpy python experiments/printed_look/render.py link out/printed/link.png

Views: link, start (the start link), close (a head), push and snap (two links, before and after), chain (laid flat, 13 pins)
and low (along that chain). hero-chain, hero-link, hero-trio (one of each part)
and hero-above (those, from above) are for showing: --wide 2400 --samples 96.
The parts are beads.py's, from --parts."""
from __future__ import annotations

import argparse
import math
import time
from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

S = 0.1                         # Blender units to a mm
PITCH = 13.0
S_HEADINGS = (34.2, 26.6, -17.2, -55.8, -56.4, -32.7, -2.2, 26.6, 51.6, 63.7, 40.5, 11.2)      # as in site_renders.py
PUSHED = 200.0                  # the heading of the link pushed in; the other is folded back to PUSH before and SNAP after
PUSH, SNAP = 65.0, 75.0         # (site_renders.py: SNAP_IN, SNAPPED)
# The three parts as the owner's export of 2027-01-01 had them: each pin's place and heading.
TRIO = (("link", 125.0, (-6.36, 4.46)), ("start", 0.0, (-0.08, 13.0)), ("end", 0.0, (4.70, 3.72)))


@dataclass
class View:
    at: tuple[float, float, float] | None       # what the eye looks at, mm; None for the middle of the pins
    wide: float                                 # how many mm wide the picture is there
    up: float                                   # how far above the table the eye is, degrees
    round: float = 0.0                          # how far it has gone round to the right, degrees; the lights go with it
    lens: float = 0.1                           # how wide the lens is open, mm: about 3 blurs what is nearer and further
    size: tuple[int, int] = (1000, 720)
    sheen: float = 0.0                          # a light from the front left, which runs along the layers


VIEWS = {"link": View((-5.5, 3, 5.6), 31, 32), "start": View((-5.5, 3, 5.6), 31, 40), "close": View((0, 0, 9.5), 12, 36),
         "push": View((-3, 5.5, 5.5), 50, 44), "snap": View((3, 4, 5.5), 38, 40),
         "chain": View(None, 134, 46, size=(1500, 560)), "low": View((76, -12, 7), 58, 17, size=(1400, 700)),
         # For showing: the lens open.
         "hero-chain": View((73, -19, 7.5), 62, 15, -14, 2.0, (1400, 700), 130), "hero-link": View((-5.5, 3, 6), 30, 22, 0, 0.9, sheen=130),
         "hero-trio": View((-2.5, 5, 5), 44, 38, -60, 1.1, sheen=130),
         "hero-above": View((-2.5, 5, 5), 46, 66, -60, 1.1, sheen=130)}


def ahead(heading: float) -> np.ndarray:
    return PITCH * np.array([math.cos(math.radians(heading)), math.sin(math.radians(heading))])


def scene(view: str) -> list[tuple[str, float, np.ndarray]]:
    """(part, heading, where its pin is) for each."""
    o = np.zeros(2)
    if view == "snap":
        return [("link", PUSHED, o), ("link", SNAP, ahead(SNAP))]
    if view == "push":
        return [("link", PUSHED, o), ("link", PUSH, ahead(PUSHED) + ahead(PUSH))]
    if view in ("hero-trio", "hero-above"):
        return [(name, heading, np.array(at)) for name, heading, at in TRIO]
    if view in ("chain", "low", "hero-chain"):
        pins = np.vstack([o, np.cumsum([ahead(h) for h in S_HEADINGS], 0)])
        names = ["link"] * (len(S_HEADINGS) - 1) + ["start"]
        return [("end", S_HEADINGS[0], o), *zip(names, S_HEADINGS, pins[1:], strict=True)]
    return [("start" if view == "start" else "link", -28.0, o)]


def plastic(name: str, color: tuple[float, float, float], rough: float) -> bpy.types.Material:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t, b = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (*color, 1), rough
    at, noise, bump = (t.nodes.new(f"ShaderNode{n}") for n in ("TexCoord", "TexNoise", "Bump"))     # never quite even
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 18, 3
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.12, 0.02 * S
    t.links.new(at.outputs["Object"], noise.inputs["Vector"])
    t.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    t.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def part(file: Path, materials: list[bpy.types.Material]) -> bpy.types.Mesh:
    d = np.load(file)
    f = d["f"]
    m = bpy.data.meshes.new(file.stem)
    m.vertices.add(len(d["v"]))
    m.vertices.foreach_set("co", (d["v"] * S).ravel())
    m.loops.add(f.size)
    m.loops.foreach_set("vertex_index", f.ravel())
    m.polygons.add(len(f))
    m.polygons.foreach_set("loop_start", np.arange(0, f.size, 3, dtype=np.int32))
    for x in materials:
        m.materials.append(x)
    m.polygons.foreach_set("material_index", d["white"].astype(np.int32))
    m.update(calc_edges=True)
    m.shade_smooth()
    m.normals_split_custom_set_from_vertices(d["n"].tolist())
    return m


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("view", choices=VIEWS)
    ap.add_argument("out", type=Path)
    ap.add_argument("--parts", type=Path, default=Path("out/printed"))
    ap.add_argument("--wide", type=int, help="pixels across, instead of the view's own")
    ap.add_argument("--samples", type=int, default=48)
    a = ap.parse_args()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene

    def put(name: str, data: bpy.types.ID, at: Vector, look: Vector | None = None) -> bpy.types.Object:
        o = bpy.data.objects.new(name, data)
        o.location = at
        if look is not None:
            o.rotation_euler = (look - at).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)
        return o

    both = [plastic("black", (0.009, 0.009, 0.010), 0.38), plastic("white", (0.72, 0.72, 0.69), 0.42)]
    here = scene(a.view)
    meshes = {n: part(a.parts / f"{n}.npz", both) for n in {n for n, _, _ in here}}
    for name, heading, at in here:
        put(name, meshes[name], Vector((*at, 0)) * S).rotation_euler.z = math.radians(heading)

    v = VIEWS[a.view]
    middle = v.at
    if middle is None:
        pins = np.array([at for _, _, at in here])
        middle = (*(pins.min(0) + pins.max(0)) / 2, 5)
    round_ = Matrix.Rotation(math.radians(v.round), 3, "Z")
    c, k = Vector(middle) * S, max(v.wide / 31, 0.8)

    table = bpy.data.meshes.new("table")
    table.from_pydata([(-90, -90, 0), (90, -90, 0), (90, 90, 0), (-90, 90, 0)], [], [(0, 1, 2, 3)])
    gray = bpy.data.materials.new("table")
    gray.use_nodes = True
    gray.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.57, 0.57, 0.55, 1)
    gray.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.8
    table.materials.append(gray)
    put("table", table, Vector((0, 0, 0)))

    # A large soft light from the upper left, a weaker one from behind on the right, and the room.
    for at, size, power in (((-38, 8, 42), 22, 520), ((30, 26, 20), 12, 150), ((-34, -40, 16), 14, v.sheen)):
        light = bpy.data.lights.new("light", "AREA")
        light.size, light.energy = size * k * S, power * k * k
        put("light", light, c + round_ @ Vector(at) * k * S, c)
    sc.world = bpy.data.worlds.new("room")
    sc.world.use_nodes = True
    room = sc.world.node_tree.nodes["Background"]
    room.inputs[0].default_value, room.inputs[1].default_value = (0.95, 0.97, 1, 1), 0.32

    lens = bpy.data.cameras.new("camera")
    lens.lens, lens.sensor_width = 100, 36
    far = v.wide * S * lens.lens / lens.sensor_width
    e = math.radians(v.up)
    sc.camera = put("camera", lens, c + round_ @ Vector((0, -math.cos(e), math.sin(e))) * far, c)
    lens.dof.use_dof, lens.dof.focus_distance, lens.dof.aperture_fstop = True, far - 3 * S, lens.lens / 1000 / (v.lens * S)

    r = sc.render
    r.engine = "CYCLES"
    r.resolution_x, r.resolution_y = v.size
    r.resolution_percentage = round(100 * (a.wide or v.size[0]) / v.size[0])
    sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.adaptive_threshold = a.samples, True, 0.02
    sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure = "AgX", "AgX - Medium High Contrast", 0.3
    a.out.parent.mkdir(parents=True, exist_ok=True)
    r.filepath = str(a.out.resolve())
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"{a.out}: {time.time() - t:.0f} s")


if __name__ == "__main__":
    main()
