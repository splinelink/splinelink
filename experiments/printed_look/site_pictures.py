"""The eight renders on /print/ and /buy/, with the parts as they are printed: the scenes, the eye and the scale are
experiments/site_renders.py's (PICTURES), the parts slice.py's, and the drawing Blender's Cycles.

    uv run python experiments/printed_look/slice.py
    uv run --no-project --python 3.13 --with bpy --with opencv-python-headless --with shapely --with trimesh --with scipy \\
        --with pillow --with mapbox-earcut python experiments/printed_look/site_pictures.py [PICTURE ...] [--out out/renders]

Each picture is orthographic and cut to what is in it, and the background is transparent but for the shadow, for the pages'
own gray. With no --out they go into the site; set the <img>'s width and height to what this prints."""
from __future__ import annotations

import argparse
import math
import sys
import tempfile
from pathlib import Path

import bpy
import cv2
import numpy as np
from mathutils import Vector
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
import render  # noqa: E402
import site_renders as site  # noqa: E402

S = render.S
PAD = 24.0                      # room for the shadow, mm, before what is empty is cut off
SHADOW = 0.62                   # how dark the table is where no light comes
FAR = 300.0                     # the eye's and the lights' distance, mm


class Part:
    """Stands in for a site_renders.Solid in its scenes: only says which part goes where."""

    def __init__(self, name: str):
        self.name = name

    def at(self, heading: float = 0.0, x: float = 0.0, y: float = 0.0) -> tuple[str, float, float, float]:
        return self.name, heading, x, y


def wood() -> bpy.types.Material:
    m = bpy.data.materials.new("wood")
    m.use_nodes = True
    t, b = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    at, stretch, noise, ramp = (t.nodes.new(f"ShaderNode{n}") for n in ("TexCoord", "Mapping", "TexNoise", "ValToRGB"))
    stretch.inputs["Scale"].default_value = (0.1, 1.5, 1.5)             # the grain, along x
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 2.2, 7
    noise.inputs["Distortion"].default_value = 0.5
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.3, 0.7
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.30, 0.185, 0.095, 1), (0.50, 0.345, 0.20, 1)
    b.inputs["Roughness"].default_value = 0.55
    for out, into in ((at.outputs["Object"], stretch.inputs["Vector"]), (stretch.outputs["Vector"], noise.inputs["Vector"]),
                      (noise.outputs["Fac"], ramp.inputs["Fac"]), (ramp.outputs["Color"], b.inputs["Base Color"])):
        t.links.new(out, into)
    return m


def pixels(path: Path) -> np.ndarray:
    im = bpy.data.images.load(str(path))
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    out = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(out)
    bpy.data.images.remove(im)
    return out.reshape(h, w, 4)[::-1]


def draw(name: str, parts: Path, samples: int) -> Image.Image:
    picture = site.PICTURES[name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene

    def put(data: bpy.types.ID, at: Vector, look: Vector | None = None) -> bpy.types.Object:
        o = bpy.data.objects.new(data.name, data)
        o.location = at
        if look is not None:
            o.rotation_euler = (look - at).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)
        return o

    both = [render.plastic("black", (0.010, 0.010, 0.011), 0.36), render.plastic("white", (0.78, 0.78, 0.75), 0.42)]
    if not picture.shadow:                      # under the diagram's brighter light, as black as in the others
        both[0].node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.12
    meshes, things, corners = {}, [], []
    for item in picture.scene():
        item = item.at() if isinstance(item, Part) else item
        if isinstance(item, tuple):
            part, heading, x, y = item
            if part not in meshes:
                meshes[part] = render.part(parts / f"{part}.npz", both)
            o = put(meshes[part], Vector((x, y, 0)) * S)
            o.rotation_euler.z = math.radians(heading)
            v = np.load(parts / f"{part}.npz")["v"]
            c, s = math.cos(math.radians(heading)), math.sin(math.radians(heading))
            corners.append(v @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) + [x, y, 0])
        else:                                   # the molding
            v = item.corners.reshape(-1, 3)
            mesh = bpy.data.meshes.new("molding")
            mesh.from_pydata((v * S).tolist(), [], np.arange(len(v)).reshape(-1, 3).tolist())
            mesh.normals_split_custom_set(item.normals.reshape(-1, 3).tolist())
            mesh.materials.append(wood())
            o = put(mesh, Vector((0, 0, 0)))
            corners.append(v)
        things.append(o)

    # The picture's frame: right and down in it, as in site_renders.draw.
    up, scale = math.radians(picture.up), picture.scale
    eye = np.array([0, -math.cos(up), math.sin(up)])
    down = np.array([0, -math.sin(up), -math.cos(up)])
    flat = np.concatenate(corners) @ np.array([[1, 0, 0], down]).T
    near, off = flat.min(0), flat.max(0)
    pad = PAD if picture.shadow else 0.5
    lo = near - pad
    w, h = np.ceil((off + pad - lo) * scale).astype(int)
    mid = lo + np.array([w, h]) / scale / 2
    centre = Vector(mid[0] * np.array([1, 0, 0]) + mid[1] * down) * S

    lens = bpy.data.cameras.new("camera")
    lens.type, lens.ortho_scale, lens.clip_end = "ORTHO", max(w, h) / scale * S, 1000
    sc.camera = put(lens, centre + Vector(eye) * FAR * S, centre)
    middle = Vector(np.concatenate(corners).mean(0)) * S
    wide = max(np.ptp(flat[:, 0]), 30.0) / 30
    # From the upper left; from behind on the right; and along the layers from the front left. The side view is a diagram,
    # evenly lit from the front, and so brightly that its rim is white against the pages' gray.
    lamps, sky = ((picture.key, 0.55, 1.0), ((0.75, 0.65, 0.5), 0.3, 0.22), ((-0.62, -0.75, 0.3), 0.4, 0.34)), 0.38
    if not picture.shadow:
        lamps, sky = (((-0.3, -1, 0.35), 0.5, 0.9), ((0.35, -1, 0.1), 0.5, 0.35)), 1.6
    for toward, size, strength in lamps:
        light = bpy.data.lights.new("light", "AREA")
        light.size, light.energy = size * FAR * S * min(wide, 1.3), 13500 * strength * (FAR * S / 30) ** 2
        put(light, middle + Vector(toward).normalized() * FAR * S, middle)
    sc.world = bpy.data.worlds.new("room")
    sc.world.use_nodes = True
    room = sc.world.node_tree.nodes["Background"]
    room.inputs[0].default_value, room.inputs[1].default_value = (0.95, 0.97, 1, 1), sky

    table = bpy.data.meshes.new("table")
    table.from_pydata([(-90, -90, 0), (90, -90, 0), (90, 90, 0), (-90, 90, 0)], [], [(0, 1, 2, 3)])
    gray = bpy.data.materials.new("table")
    gray.use_nodes = True
    gray.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.57, 0.57, 0.55, 1)
    gray.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
    gray.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
    table.materials.append(gray)
    floor = put(table, Vector((0, 0, 0)))

    r = sc.render
    r.engine, r.film_transparent = "CYCLES", True
    r.resolution_x, r.resolution_y = int(w), int(h)
    sc.cycles.use_denoising, sc.cycles.adaptive_threshold, sc.cycles.seed = True, 0.015, 0

    def shoot(file: Path, kind: str, n: int) -> np.ndarray:
        r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = kind, "RGBA", "16"
        sc.cycles.samples, r.filepath = n, str(file)
        bpy.ops.render.render(write_still=True)
        return pixels(file)

    with tempfile.TemporaryDirectory() as d:
        # The parts, with the table there only for the light it gives back.
        floor.visible_camera = False
        sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure = "AgX", "AgX - Medium High Contrast", 0.35
        (x0, y0), (x1, y1) = (near - 0.3 - lo) * scale / (w, h), (off + 0.3 - lo) * scale / (w, h)
        r.use_border, r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = True, x0, x1, 1 - y1, 1 - y0
        seen = shoot(Path(d) / "parts.png", "PNG", samples)
        table_dark = np.zeros((h, w), np.float32)
        if picture.shadow:
            # The table with the parts' shadows, against the table with nothing on it: soft, so a quarter of the size will do.
            floor.visible_camera, r.use_border, r.resolution_percentage = True, False, 25
            for o in things:
                o.visible_camera = False
            with_parts = shoot(Path(d) / "with.exr", "OPEN_EXR", 48)[..., :3].mean(-1)
            for o in things:
                o.hide_render = True
            bare = shoot(Path(d) / "bare.exr", "OPEN_EXR", 48)[..., :3].mean(-1)
            table_dark = SHADOW * (1 - with_parts / cv2.GaussianBlur(bare, (0, 0), 4)).clip(0, 1)
            table_dark = cv2.resize(table_dark, (int(w), int(h)), interpolation=cv2.INTER_CUBIC)
            table_dark = ((table_dark - 0.05) / 0.95).clip(0)           # it ends, not far off, and without an edge
            toe = (table_dark / 0.08).clip(0, 1)
            table_dark *= toe**2 * (3 - 2 * toe)

    ink = np.zeros((h, w), np.float32)
    if picture.arrow:
        at = (np.c_[picture.arrow(), np.zeros(len(picture.arrow()))] @ np.array([[1, 0, 0], down]).T - lo) * scale
        fine = np.zeros((h * 4, w * 4), np.uint8)
        cv2.fillPoly(fine, [np.round(at * 4 * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        ink = cv2.resize(fine, (int(w), int(h)), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    over = seen[..., 3]
    under = 1 - over
    alpha = over + (ink + table_dark * (1 - ink)) * under
    rgb = (seen[..., :3] * over[..., None] * 255 + site.INK * (ink * under)[..., None]) / alpha[..., None].clip(1e-4)
    out = np.dstack([rgb, alpha * 255]).round().clip(0, 255).astype(np.uint8)
    edge = 2 if picture.shadow else 100         # the side view is to scale: no wider than the part
    out[out[..., 3] <= 2] = 0
    ys, xs = np.nonzero(out[..., 3] > edge)
    return Image.fromarray(out[ys.min():ys.max() + 1, xs.min():xs.max() + 1])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("names", nargs="*", metavar="PICTURE", help=f"which, of {', '.join(site.PICTURES)}; all if none is named")
    ap.add_argument("--parts", type=Path, default=Path("out/design"))
    ap.add_argument("--out", type=Path, help="write them here, not into the site")
    ap.add_argument("--samples", type=int, default=128)
    a = ap.parse_args()
    if unknown := set(a.names) - set(site.PICTURES):
        ap.error(f"no such picture: {', '.join(sorted(unknown))}. There are {', '.join(site.PICTURES)}")
    site.parts = lambda: {n: Part(n) for n in ("link", "start", "end")}
    names = a.names or list(site.PICTURES)
    # Those of one height are made together.
    for group in [*site.SAME_HEIGHT, *((n,) for n in site.PICTURES if not any(n in g for g in site.SAME_HEIGHT))]:
        if not set(group) & set(names):
            continue
        made = {name: draw(name, a.parts, a.samples) for name in group}
        tallest = max(im.height for im in made.values())
        for name in sorted(set(group) & set(names)):
            im = made[name].crop((0, made[name].height - tallest, made[name].width, made[name].height))
            folder = a.out or site.PICTURES[name].folder
            folder.mkdir(parents=True, exist_ok=True)
            im.save(folder / f"{name}.webp", quality=86, alpha_quality=90, method=6)
            size = (folder / f"{name}.webp").stat().st_size / 1024
            print(f'{name}.webp: width="{im.width}" height="{im.height}", {size:.0f} KB', flush=True)


if __name__ == "__main__":
    main()
