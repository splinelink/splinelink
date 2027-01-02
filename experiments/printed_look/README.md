# The chain as it is printed

Pictures of the parts with their real layer lines, top lines and seams: all the renders on `/buy/` and `/print/`.

**The eight plain ones** come from `models/` alone: `slice.py` slices the design with the settings in `print.ini`, and `site_pictures.py` draws the scenes of `experiments/site_renders.py` (the commands: `web/README.md`, *Pictures*).

**The top picture of `/buy/` and the three parts together on `/print/`** were made from the owner's own sliced file:

```bash
for v in hero-chain hero-trio; do uv run --no-project --python 3.13 --with bpy python experiments/printed_look/render.py $v out/hero/$v.png --wide 2400 --samples 96; done
uv run python experiments/printed_look/to_site.py out/hero
```

There is no texture: `beads.py` reads the G-code that the printer gets and sweeps a bead of plastic along every extrusion, and `render.py` draws the mesh in Blender's Cycles. Any renderer that takes a mesh could draw it.

```bash
uv run python experiments/printed_look/beads.py PLATE.bgcode                         # or .gcode, .gcode.3mf; seconds -> out/printed/*.npz
uv run --no-project --python 3.13 --with bpy python experiments/printed_look/render.py chain out/printed/chain.png
```

- **The file to slice:** the 13-pin 3MF that `/print/` offers, or your own plate of the same parts, upright. The print version's sleeve is tilted 1° (docs/snap-chain.md), which doesn't show in these views; `slice.py` has the straight one. The G-code stays out of the repository.
- **Approximate:** how far a bead's side bulges (`BULGE`, 0.05 mm) and the plastic's gloss are chosen by eye, not measured on a print. Stringing, sagging and ringing are not in it. The white filament starts at the file's color change, or at the design's height if it has none.
- **Pinholes** where the top lines meet the arm's walls are in the G-code, so a print has them too.
- **Scale:** a 0.2 mm layer needs about 5 pixels to be seen as a line. At 10 pixels to a mm, a whole chain 1500 px wide, the lines are only a texture.
