# The snap-fit chain link

| File | What it is |
|---|---|
| `3DP_Link_Ver_MF_DESIGN_Version_1JAN2027.step` | The link as designed, for modifying it, and the reference that the software models (`experiments/snap_link_geometry.py` reads its numbers from it) |
| `3DP_Link_Ver_MF_Print_Version_1JAN2027.3mf` and `.step` | The parts to print, one of each: the link with its sleeve tilted 1° to correct the print, the start link and the end pin. Print from the 3MF |
| `snap-link.stl.gz` | A mesh of the reference, for `splinelink fixed-chain` and the simulated photos |
| `3DP_Link_Ver_MF.step`, `3DP_Link_Ver_MF_deskew.step` | The version before (2026-11): flat heads, and a start link with a solid column. It fits the new one, and measures the same |

License: CC BY-NC-SA 4.0 with an additional permission; see [LICENSE](LICENSE). The splinelink name and logo are not part of the license: how to use them is in the [trademark policy](../TRADEMARKS.md).

The website's `/print/` page offers the default 13-pin chain laid out to print, and each part in a file of its own for a chain of any length. `npm run assets` (in `web/`) makes those files from the 3MF (`web/scripts/print_3mf.py`) and copies this license. A revised link gets new file names rather than replacing these. The print version's files are the owner's exports with each part straightened and set level on z = 0, by `web/scripts/step_parts.py` and `print_3mf.py`, which say how.
