"""Can a chain drawn on a computer's screen be measured with a phone?

For a page that lets someone try the site without a chain (docs/screen-chain.md).
draw.ts, beside this file, draws the chain with the site's own drawing code, in
four poses, on a white and a black page, three screens and at three sizes. This script
photographs each once with a simulated 12 MP phone camera, at one of three tilts
(each as often with every other choice), the screen's red, green and
blue stripes and the dark gaps between its pixels included, so that moire shows
as it would, and measures the photo with the pipeline as it is.

The chain's size on the screen is not told to the pipeline: a curve is compared
with the real chain's in the same pose.

Not simulated: a lamp's reflection in the glass, the screen's refresh (dark bands),
a curved screen, the phone's sharpening, and the live view. Past the chain's
surroundings the page is one even gray. About a minute and a half on four cores.

    uv run python experiments/screen_chain/photo.py [out/screen_chain]
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import cv2
import numpy as np

from splinelink.camera import focal_px_from_35mm, look_at_plane
from splinelink.chain import default_chain_path, load_chain_spec
from splinelink.pipeline import compare_to_truth, measure

SIZE = (4032, 3024)
FOCAL_35 = 24.0
SPAN = 0.55                         # the chain's longer side as a share of the photo's shorter one
TILTS = (0.0, 18.0, 35.0)          # the coach takes the photo up to 35
SUB = 3                             # samples across a photo pixel, each way
GAP = 0.12                          # the dark share of a screen pixel, each way
VEIL = 0.02                         # the room's light off the screen, as a share of its white


def photograph(screen: np.ndarray, dot_mm: float, pins_px: np.ndarray, tilt: float, turn: float, rng) -> tuple[np.ndarray, float]:
    """A gray photo of the screen (linear light in, sRGB out), and its focal length in pixels."""
    f = focal_px_from_35mm(FOCAL_35, SIZE)
    mid = (pins_px.min(axis=0) + pins_px.max(axis=0)) / 2
    long_mm = np.ptp(pins_px, axis=0).max() * dot_mm
    cam = look_at_plane(f, SIZE, f * long_mm / (SPAN * SIZE[1]), tilt_deg=tilt, tilt_direction_deg=turn, roll_deg=7.0)
    H = cam.K @ np.c_[cam.R[:, :2], cam.t]                      # screen mm (y up, from mid) -> photo
    inv = np.linalg.inv(H)
    linear = (screen.astype(np.float32) / 255.0) ** 2.2
    off = linear[4, 4]                                          # past the drawing, the page goes on
    h, w = screen.shape[:2]
    corners = (np.array([[0, 0], [w, 0], [w, h], [0, h]]) - mid) * dot_mm * [1, -1]
    seen = np.c_[corners, np.ones(4)] @ H.T
    seen = seen[:, :2] / seen[:, 2:]
    u0, v0 = np.maximum(seen.min(axis=0).astype(int), 0)
    u1, v1 = np.minimum(seen.max(axis=0).astype(int) + 1, SIZE)
    u, v = np.meshgrid(np.arange(u0, u1, dtype=np.float32), np.arange(v0, v1, dtype=np.float32))
    near = np.zeros(u.shape, np.float32)
    for i in range(SUB):
        for j in range(SUB):
            x, y = u + (i + 0.5) / SUB - 0.5, v + (j + 0.5) / SUB - 0.5
            w = inv[2, 0] * x + inv[2, 1] * y + inv[2, 2]
            X = (inv[0, 0] * x + inv[0, 1] * y + inv[0, 2]) / w / dot_mm + mid[0]
            Y = -(inv[1, 0] * x + inv[1, 1] * y + inv[1, 2]) / w / dot_mm + mid[1]
            col, row = np.floor(X), np.floor(Y)
            fx, fy = X - col, Y - row
            inside = (col >= 0) & (row >= 0) & (col < screen.shape[1]) & (row < screen.shape[0])
            c, r = np.where(inside, col, 0).astype(int), np.where(inside, row, 0).astype(int)
            stripe = np.minimum((fx * 3).astype(int), 2)
            light = np.where(inside, linear[r, c, stripe], off[stripe])
            lit = (np.abs(fx * 3 - stripe - 0.5) < 0.5 - GAP) & (np.abs(fy - 0.5) < 0.5 - GAP / 2)
            # Gray: each stripe is one colour, three times as bright as the pixel's average.
            near += light * lit * np.array([0.299, 0.587, 0.114], np.float32)[stripe] * 3
    total = np.full((SIZE[1], SIZE[0]), float(off @ [0.299, 0.587, 0.114]), np.float32)
    total[v0:v1, u0:u1] = near / (SUB * SUB * (1 - 2 * GAP) * (1 - GAP))
    total = cv2.GaussianBlur(total + VEIL, (0, 0), 0.8)         # the lens and the colour filter
    total *= 0.85 / np.percentile(total, 99.5)                  # exposed for the brightest part
    total += rng.normal(0, 1, total.shape).astype(np.float32) * np.sqrt(np.maximum(total, 0) * 2e-4 + 1e-5)
    return (np.clip(total, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8), f


def run(job: tuple[Path, dict, float, int]) -> dict:
    out, case, tilt, seed = job
    spec = load_chain_spec(default_chain_path())
    rng = np.random.default_rng(seed)
    screen = cv2.cvtColor(cv2.imread(str(out / case["file"])), cv2.COLOR_BGR2RGB)
    truth = np.array(case["pins_mm"]) * [1, -1]                 # the screen's y runs down
    photo, f = photograph(screen, case["dot_mm"], np.array(case["pins_px"]), tilt, float(rng.uniform(0, 360)), rng)
    if case["pose"] == "s" and case["size"] == 1:
        cv2.imwrite(str(out / f"photo-{case['file'][:-4]}.jpg"), photo)
    row = {k: case[k] for k in ("pose", "bg", "screen", "size")} | {"tilt": tilt}
    try:
        m = measure(photo, spec, f)
    except ValueError as err:
        return row | {"pins": 0, "warnings": [str(err)]}
    row |= {"pins": len(m.pins_mm), "warnings": [w.code for w in m.warnings]}
    if row["pins"] == len(truth):
        row["error"] = compare_to_truth(m.pins_mm, truth)["max_error_mm"]
    return row


def main() -> None:
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "out/screen_chain")
    cases = json.loads((out / "cases.json").read_text())
    places = {k: sorted({c[k] for c in cases}) for k in ("pose", "bg", "screen", "size")}
    jobs = [(out, c, TILTS[sum(places[k].index(c[k]) for k in places) % len(TILTS)], n) for n, c in enumerate(cases)]
    cv2.setNumThreads(1)
    with ProcessPoolExecutor() as pool:
        rows = list(pool.map(run, jobs))
    (out / "results.json").write_text(json.dumps(rows, indent=1))
    for key in ("bg", "screen", "size", "pose", "tilt"):
        groups = defaultdict(list)
        for r in rows:
            groups[r[key]].append(r)
        for name, rs in groups.items():
            errors = [r["error"] for r in rs if "error" in r]
            print(f"{key:7} {name!s:7} all pins {len(errors):3}/{len(rs):3}   worst pin, mm: median "
                  f"{np.median(errors) if errors else float('nan'):.3f}, most {max(errors, default=float('nan')):.3f}   "
                  f"with a warning {sum(bool(r['warnings']) for r in rs)}")


if __name__ == "__main__":
    main()
