// The picture that a link to the site shows in a message, a forum or a search: public/link-preview.png,
// 1200 x 630 px, one for every page (src/pages/share.ts puts its address in their <head>s).
//
//   npm run link-preview     (from web/; Chromium through Playwright draws it)
//
// The words left; right, the opening's ukulele with the chain on it (src/opening/drawn.ts) and, straight under it at
// the same scale, the curve through the points where the chain touches it, on the sketch's paper. A drawing, true to
// scale, and only of what the site itself shows. Run it again after a change to the opening's words, its ukulele or
// tokens.css, and commit the PNG, so that building the site doesn't need Chromium.
//
// Messengers keep a picture by its address for days or for good: a new picture is seen at once only under a new name.

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import type * as Drawn from "../src/opening/drawn";
import type * as Overlay from "../src/opening/overlay";
import type * as Things from "../src/opening/things";
import { PREVIEW } from "../src/pages/share";

/** Where the words end, how much of the right side the sketch has, and the ukulele's 16:9 picture: its width, and how
 * far its top is above the card's, so that the chain is in the middle of what is left. Px. */
const SPLIT = 560, SKETCH = 230, WIDE = 1010, UP = 60;
/** The second of the shot at which the chain is on the ukulele (src/opening/motion.ts, T.wrap to T.hold). */
const WRAPPED = 2.1;

const src = fileURLToPath(new URL("../src", import.meta.url));
const made = await build({
  stdin: {
    resolveDir: src, loader: "ts",
    contents: `import "./styles/tokens.css"; import "./opening/opening.css";
      export * from "./opening/drawn"; export * from "./opening/things"; export * from "./opening/overlay";`,
  },
  bundle: true, write: false, outdir: "/", format: "iife", globalName: "opening", loader: { ".woff2": "dataurl" },
});
const text = (end: string) => made.outputFiles.find((f) => f.path.endsWith(end))!.text;

const right = PREVIEW.width - SPLIT;
const html = `<!doctype html><style>${text(".css")}
body { margin: 0; background: var(--page); color: var(--ink); font-family: var(--f-ui); overflow: hidden; }
.name, h1, p { position: absolute; left: 56px; margin: 0; white-space: nowrap; }
.name { top: 52px; font: 500 38px/1 var(--f-data); }
.name span { color: var(--muted); }
h1 { top: 206px; font: 700 100px/1 var(--f-ui); letter-spacing: -.02em; }
h1 em { font-style: normal; color: var(--curve); }
p { bottom: 50px; font-size: 34px; line-height: 1.3; }
.demo { position: absolute; left: ${SPLIT}px; top: 0; width: ${right}px; height: ${PREVIEW.height}px; border: 0; border-radius: 0; box-shadow: -2px 0 var(--ink); }
.demo .pic { position: absolute; width: ${WIDE}px; height: ${WIDE * 9 / 16}px; left: ${(right - WIDE) / 2}px; top: ${-UP}px; }
.demo .sketch { position: absolute; left: 0; bottom: 0; width: ${right}px; height: ${SKETCH}px; border-top: 2px solid var(--ink); }
</style>
<div class="name">spline<span>·</span>link</div>
<h1>A ruler<br>for <em>curves</em>.</h1>
<p>Trace an irregular shape<br>and bring it into CAD.</p>
<div class="demo"><div class="pic"></div><svg class="sketch"></svg></div>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: PREVIEW.width, height: PREVIEW.height }, colorScheme: "light" });
  const wrong: string[] = [];
  page.on("pageerror", (e) => wrong.push(String(e)));
  await page.setContent(html);
  await page.addScriptTag({ content: text(".js") });
  await page.evaluate(({ t, wide, right, sketch }) => {
    const { drawnDemo, DRAW, pathOf } = (globalThis as unknown as { opening: typeof Drawn & typeof Things & typeof Overlay }).opening;
    const pic = document.querySelector(".pic")!, paper = document.querySelector(".sketch")!;
    drawnDemo(pic)({ key: "ukulele", t, alone: true });
    // The sketch under it: the same millimetres to a pixel, and the same left edge.
    const [x, , w] = pic.querySelector("svg[viewBox]")!.getAttribute("viewBox")!.split(" ").map(Number) as [number, number, number];
    const { scene, flip } = DRAW.ukulele(), mm = w / wide, touch = scene.touch.map(flip), ys = touch.map((p) => p[1]);
    const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
    const grid = (step: number) => Array.from({ length: 2 * 400 / step + 1 }, (_, i) => i * step - 400).map((v) => `M${v} -400V400M-400 ${v}H400`).join("");
    paper.setAttribute("viewBox", `${x + (wide - right) / 2 * mm} ${middle - sketch / 2 * mm} ${right * mm} ${sketch * mm}`);
    paper.innerHTML = `<rect x="-400" y="-400" width="800" height="800" fill="#f5f6f9"/>
      <path d="${grid(10)}" stroke="#ccd3de" stroke-width=".4"/><path d="${grid(50)}" stroke="#b3bccb" stroke-width=".7"/>
      <path d="${pathOf(scene.curve.map(flip))}" fill="none" stroke="var(--curve)" stroke-width="2" stroke-linecap="round"/>
      ${touch.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="2.6" fill="var(--curve)"/>`).join("")}`;
  }, { t: WRAPPED, wide: WIDE, right, sketch: SKETCH });
  // Until the faces are in, the words are in another one.
  const faces = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === "loaded").length;
  });
  if (wrong.length || faces < 3) throw new Error(wrong.join("\n") || `only ${faces} of the 3 faces loaded`);
  const png = await page.screenshot();
  writeFileSync(fileURLToPath(new URL(`../public/${PREVIEW.file}`, import.meta.url)), png);
  console.log(`public/${PREVIEW.file}: ${PREVIEW.width} x ${PREVIEW.height} px, ${Math.round(png.length / 1024)} KiB`);
} finally {
  await browser.close();
}
