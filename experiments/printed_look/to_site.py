"""The site's two pictures of the printed chain, from render.py's large ones:

    uv run python experiments/printed_look/to_site.py out/hero

OUT/hero-chain.png and OUT/hero-trio.png go to /buy/ and /print/ as webp. After a change of size, set the <img>'s width and
height to what this prints (tests/test_site_renders.py checks them)."""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

SRC = Path(__file__).resolve().parents[2] / "web" / "src"
# Three pixels to one on a phone, two on a computer.
PICTURES = {"hero-chain": (SRC / "pages" / "img" / "printed-chain.webp", 1600),
            "hero-trio": (SRC / "print" / "img" / "printed-parts.webp", 1200)}


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("usage: to_site.py FOLDER, where render.py put hero-chain.png and hero-trio.png")
    for name, (path, wide) in PICTURES.items():
        im = Image.open(Path(sys.argv[1]) / f"{name}.png").convert("RGB")
        im = im.resize((wide, round(im.height * wide / im.width)), Image.Resampling.LANCZOS)
        im.save(path, quality=82, method=6)
        print(f'{path.name}: width="{im.width}" height="{im.height}", {path.stat().st_size / 1024:.0f} KB')


if __name__ == "__main__":
    main()
