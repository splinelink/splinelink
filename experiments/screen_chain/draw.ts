// Draws the snap-fit chain as the site draws it (web/src/drawing/chain-art.ts), posed, on a plain page: one PNG for
// each pose, background and size on the screen, a picture pixel to a screen pixel, with the pins' true places beside
// it. photo.py photographs them. From web/:
//
//   node_modules/.bin/esbuild ../experiments/screen_chain/draw.ts --bundle --platform=node --packages=external --format=esm --outfile=../out/screen_chain/draw.mjs
//   node ../out/screen_chain/draw.mjs ../out/screen_chain
//
// With `tight` after the folder: instead, the sharpest poses that the desktop page lets the chain be dragged into
// (web/src/desktop/pose.ts), on the white page it has there. In a folder of their own.

import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chainArt } from "../../web/src/drawing/chain-art";
import { SNAP } from "../../web/src/drawing/test-looks";
import { boxFor, drag, setPose } from "../../web/src/desktop/pose";

const { chromium } = createRequire(`${process.cwd()}/`)("@playwright/test");

/** Each pose by the turn at every inner pin, degrees (13 pins: 11 turns). */
const POSES: Record<string, number[]> = {
  s: [18, 18, 18, 18, 10, 0, -10, -18, -18, -18, -18],
  hook: [0, 0, 0, 5, 20, 40, 45, 40, 20, 0, 0],
  wave: [35, 20, -20, -45, -35, 0, 35, 45, 20, -20, -35],
  gentle: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
};
/** The page behind the chain. */
const PAGES: Record<string, string> = { white: "#ffffff", black: "#111111" };
/** Screens: mm a pixel. A 24-inch 1080p monitor, a 27-inch 1440p one and a laptop's Retina panel. */
const SCREENS: Record<string, number> = { "1080p": 0.277, "1440p": 0.233, retina: 0.112 };
/** The chain's size on the screen, as a share of the real one's. */
const SIZES = [0.5, 1, 1.5];

const out = process.argv[2]!;
mkdirSync(out, { recursive: true });

type Pins = [number, number][];

function pins(turns: number[]): Pins {
  const at: Pins = [[0, 0]];
  let a = 0;
  for (let k = 0; k <= turns.length; k++) {
    const [x, y] = at[k]!;
    at.push([x + SNAP.pitch_mm * Math.cos(a), y + SNAP.pitch_mm * Math.sin(a)]);
    a += ((turns[k] ?? 0) * Math.PI) / 180;
  }
  return at;
}

/** How sharply the chain bends altogether, degrees. */
const bending = (p: Pins) => p.slice(2).reduce((sum, c, i) => {
  const [a, b] = [p[i]!, p[i + 1]!], t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return sum + Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
}, 0) * (180 / Math.PI);

/** Of a chain pulled about at random (the same every time), the most bent pose in each of `count` runs, in mm. */
function tightPoses(count: number): Record<string, Pins> {
  const out: Record<string, Pins> = {}, box = boxFor(13);
  let x = 11;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  for (let run = 1; run <= count; run++) {
    let now = setPose("S-curve", 13), best = now;
    for (let i = 0; i < 300; i++) {
      now = drag(now, Math.floor(rnd() * 13), [rnd() * box.width, rnd() * box.height]);
      if (bending(now) > bending(best)) best = now;
    }
    out[`tight-${run}`] = best.map(([u, v]) => [u * SNAP.pitch_mm, v * SNAP.pitch_mm]);
    console.log(`tight-${run}: ${bending(best).toFixed(0)} degrees over 11 pins`);
  }
  return out;
}

const tight = process.argv[3] === "tight";
const poses: Record<string, Pins> = tight ? tightPoses(8) : Object.fromEntries(Object.entries(POSES).map(([k, turns]) => [k, pins(turns)]));
const pages = tight ? { white: PAGES.white! } : PAGES;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
const cases: object[] = [];
for (const [pose, mm] of Object.entries(poses)) {
  const [x0, x1] = [Math.min(...mm.map((p) => p[0])) - 25, Math.max(...mm.map((p) => p[0])) + 25];
  const [y0, y1] = [Math.min(...mm.map((p) => p[1])) - 25, Math.max(...mm.map((p) => p[1])) + 25];
  for (const [bg, colour] of Object.entries(pages)) for (const [screen, dot] of Object.entries(SCREENS)) for (const size of tight ? SIZES.slice(0, 2) : SIZES) {
    const s = size / dot;                       // screen pixels a chain mm
    const at = mm.map(([x, y]): [number, number] => [(x - x0) * s, (y - y0) * s]);
    const [w, h] = [Math.ceil((x1 - x0) * s), Math.ceil((y1 - y0) * s)];
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<style>body{margin:0;background:${colour};--ca-link:#161616;--ca-low:#2c2c2c;--ca-mark:#fff}</style>
      <svg width="${w}" height="${h}" style="display:block">${chainArt(SNAP, at, s)}</svg>`);
    const file = `${pose}-${bg}-${screen}-${size}.png`;
    await page.screenshot({ path: `${out}/${file}` });
    cases.push({ file, pose, bg, screen, dot_mm: dot, size, pins_px: at, pins_mm: mm });
  }
}
await browser.close();
writeFileSync(`${out}/cases.json`, JSON.stringify(cases));
console.log(`${cases.length} pictures in ${out}`);
