"""Small test photos and Python's detections on them, for the TypeScript
detector's CI test (web/src/pipeline/detect.test.ts): crops around the chain
of a realistic photo of the dot chain and one of the snap-fit chain (small in
its photo), and of plain renders of the snap-fit chain (one with dark rims on
light links), and of a rough print, cut to multiples of 16 px, so the pyramid halves them evenly.
The test over all 209 full renders runs where they are cached (out/), not in CI.

    uv run python web/scripts/golden_detect.py     # after web/scripts/golden.py
"""
from __future__ import annotations

import gzip
import json
import sys
from dataclasses import asdict, replace
from pathlib import Path

import cv2
import numpy as np

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO))

from splinelink.camera import focal_px_from_35mm, look_at_plane  # noqa: E402
from splinelink.chain import chain_presets, load_chain_spec, pins_from_turns  # noqa: E402
from splinelink.detect import detect_fiducials  # noqa: E402
from splinelink.scene import PRESETS, render_scene  # noqa: E402
from splinelink.synthetic import render_snap_photo, s_curve_pins  # noqa: E402

DIR = REPO / "web" / "src" / "pipeline" / "golden"
PHOTOS = [  # (source, name, chain preset, crop margin around the chain in px)
    (REPO / "out" / "golden-dot" / "dot-clutter-1.png", "clutter-1", "oring", 120),
    (REPO / "out" / "golden-snap" / "snap-07.png", "snap-07", "snap", 80),
    (REPO / "out" / "cv-benchmark" / "snap" / "very-far-1.png", "very-far-1", "snap", 40),
]


def chain_box(img: np.ndarray, spec) -> tuple[int, int, int, int]:
    found = detect_fiducials(img, spec)
    pts = np.array([f.center_px for f in found])
    return (*pts.min(axis=0), *pts.max(axis=0))


def dark_snap_photo():
    """The snap-fit chain printed the other way round, dark rims on light links
    (fiducial_shade "dark"), on a light gray table at a 30 degree tilt."""
    spec = replace(load_chain_spec(chain_presets()["snap"]), fiducial_shade="dark")
    pins = s_curve_pins(spec)
    size = (2000, 1500)
    cam = look_at_plane(focal_px_from_35mm(26, size), size, 260.0, tilt_deg=30.0, tilt_direction_deg=200.0,
                        roll_deg=5.0, target_mm=tuple(pins.mean(axis=0)))
    return render_snap_photo(pins, spec, cam, rng=np.random.default_rng(11), table_gray=200), spec


def rough_print():
    """A corner of the snap-fit chain from a rough print, where a head's dark cup runs together with the dark beside its rim
    on a coarse level, into a larger, loose fit than the rim's own (detect._loose)."""
    spec = load_chain_spec(chain_presets()["snap"])
    pins = pins_from_turns(spec.pitch_mm, np.radians([20, 35, -10, -40, 60, 15, -25, 90, -30, 10, -95]))
    photo = render_scene(pins, spec, replace(PRESETS["bad-print"], image_size=(2000, 1500), px_per_mm=7.0), seed=1)
    x, y = (int(v) // 16 * 16 for v in photo.pins_px[8])
    # On plain gray as large as a photo, or that level would not be looked at.
    img = np.full((1504, 1504), 150, np.uint8)
    img[656:848, 656:848] = photo.image[y - 96:y + 96, x - 96:x + 96]
    return img, spec


def main() -> None:
    out = []
    photos = [(name, cv2.imread(str(path), cv2.IMREAD_GRAYSCALE), load_chain_spec(chain_presets()[preset]), margin)
              for path, name, preset, margin in PHOTOS]
    photos += [("snap-dark", *dark_snap_photo(), 80), ("rough-print", *rough_print(), 1504)]
    for stem, img, spec, margin in photos:
        x0, y0, x1, y1 = chain_box(img, spec)
        h, w = img.shape
        x0, y0 = max(0, int(x0) - margin) // 16 * 16, max(0, int(y0) - margin) // 16 * 16
        x1, y1 = min(w, int(x1) + margin), min(h, int(y1) + margin)
        x1, y1 = x0 + (x1 - x0) // 16 * 16, y0 + (y1 - y0) // 16 * 16
        crop = np.ascontiguousarray(img[y0:y1, x0:x1])
        name = f"photo-{stem}.png"
        cv2.imwrite(str(DIR / name), crop, [cv2.IMWRITE_PNG_COMPRESSION, 9])
        fids = detect_fiducials(crop, spec)
        out.append({"photo": name, "chain": asdict(spec), "fiducials": [
            {"center_px": list(f.center_px), "outer_axes_px": list(f.outer_axes_px),
             "inner_axes_px": list(f.inner_axes_px), "angle_deg": f.angle_deg, "residual_px": f.residual_px,
             "contrast": f.contrast, "polarity": f.polarity, "surround": f.surround} for f in fids]})
        print(f"{name}: {crop.shape[1]}x{crop.shape[0]}, {len(fids)} fiducials, "
              f"{(DIR / name).stat().st_size // 1024} KiB")
    with gzip.GzipFile(DIR / "detect.json.gz", "wb", mtime=0) as f:
        f.write(json.dumps(out).encode("utf-8"))


if __name__ == "__main__":
    main()
