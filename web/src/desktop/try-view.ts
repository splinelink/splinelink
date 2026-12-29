// Trying the site without a chain (try.ts), as drawn in the tool's place: the chain on the screen, to be dragged or put
// in a set pose, and beside it the three steps, ticked from what the phone says, as the coach's are.
//
// The phone photographs this page, so what is drawn round the chain matters. The chain is black and white on white in
// either theme (the page's own chain colors turn round in the dark one, and the phone looks for light rims on dark
// links), the header's chain is hidden (try.css), and the curve is drawn over it only while the phone's camera is off.

import type { Point } from "../core/types";
import { chainArt } from "../drawing/chain-art";
import { html, nothing, svg, unsafeSVG, type TemplateResult } from "../ui/html";
import type { StepState } from "./coach";
import { renderMain } from "./curve-view";
import { boxFor, drag, POSE_NAMES, setPose, type PoseName } from "./pose";
import { pairCode } from "./setup-view";
import { splineSamples } from "./spline";
import { lastPhone, page, paired } from "./state";
import { close, keep, keepPose, pose, putPose, result, screenChain, strayCurve } from "./try";

/** An arrow key moves a pin this far, in pitches; with Shift, further. */
const KEY_STEP = { fine: 0.1, coarse: 0.5 };
const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const num = (v: number) => +v.toFixed(3);

// ---- posing -------------------------------------------------------------------------------------------------------

/** The pin being dragged, and where it was taken hold of, from its center. */
let held: { pin: number; off: Point } | null = null;
/** The pin that Tab stops at. */
let tabPin = 0;

function put(next: Point[]): void {
  putPose(next);
  renderMain();
}

/** Where a pointer is on the chain's page, in pitches. */
function at(ev: PointerEvent, svgEl: SVGSVGElement): Point {
  const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svgEl.getScreenCTM()!.inverse());
  return [p.x, p.y];
}

function take(ev: PointerEvent, n: number): void {
  const pin = Number((ev.target as Element).closest<SVGElement>("[data-pin]")?.dataset.pin ?? NaN);
  if (Number.isNaN(pin) || ev.button !== 0) return;
  const box = ev.currentTarget as SVGSVGElement, [x, y] = at(ev, box), [px, py] = pose(n)[pin]!;
  box.setPointerCapture(ev.pointerId);
  keepPose();
  held = { pin, off: [px - x, py - y] };
  tabPin = pin;
  renderMain();
}

function pull(ev: PointerEvent, n: number): void {
  if (!held) return;
  const [x, y] = at(ev, ev.currentTarget as SVGSVGElement);
  put(drag(pose(n), held.pin, [x + held.off[0], y + held.off[1]]));
}

/** The pointer let go, or taken by the browser. */
function release(): void {
  if (!held) return;
  held = null;
  renderMain();
}

function onKey(ev: KeyboardEvent, n: number): void {
  const way = ARROWS[ev.key];
  if (!way || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  ev.preventDefault();
  const by = ev.shiftKey ? KEY_STEP.coarse : KEY_STEP.fine, [x, y] = pose(n)[tabPin]!;
  if (!ev.repeat) keepPose();
  put(drag(pose(n), tabPin, [x + way[0] * by, y + way[1] * by]));
}

function set(name: PoseName, n: number): void {
  keepPose();
  put(setPose(name, n));
}

function chainView(done: ReturnType<typeof result>): TemplateResult {
  const look = screenChain();
  if (!look) return html`<div class="try-pic"></div>`;       // a moment, until the presets are in
  const n = look.n_pins, pins = pose(n), box = boxFor(n), mm = look.pitch_mm;
  const line = (ps: readonly Point[]) => ps.map((p, i) => `${i ? "L" : "M"}${num(p[0])} ${num(p[1])}`).join("");
  const points = done?.curve.points_mm.map(done.on);
  // The drawing in mm, as the chain's is; the pins and the curve on it in pitches.
  return html`<div class="try-pic"><svg class=${held ? "held" : nothing} viewBox="0 0 ${num(box.width)} ${num(box.height)}" role="group"
      aria-label="A chain that can be posed. Drag a pin, or move it with the arrow keys."
      @pointerdown=${(ev: PointerEvent) => take(ev, n)} @pointermove=${(ev: PointerEvent) => pull(ev, n)} @lostpointercapture=${release}
      @keydown=${(ev: KeyboardEvent) => onKey(ev, n)}>
    <g transform="scale(${1 / mm})">${unsafeSVG(chainArt(look, pins.map(([x, y]): Point => [x * mm, y * mm]), 1))}</g>
    ${points && !page.phoneCamera ? svg`<g class="found"><path d=${line(splineSamples(points))}/>${points.map((p) =>
      svg`<circle cx=${num(p[0])} cy=${num(p[1])} r=".07"/>`)}</g>` : nothing}
    ${pins.map((p, i) => svg`<circle class="pin" data-pin=${i} cx=${num(p[0])} cy=${num(p[1])} r=".5" role="button" tabindex=${i === tabPin ? 0 : -1}
      aria-label=${`Pin ${i + 1} of ${n}`} @focus=${() => void (tabPin = i)}/>`)}
  </svg></div>
  <div class="try-poses"><span>Drag any pin to pose the chain.</span><span class="spacer"></span>${POSE_NAMES.map((name) =>
    html`<button type="button" class="btn small" data-pose=${name} @click=${() => set(name, n)}>${name}</button>`)}</div>`;
}

// ---- the steps ----------------------------------------------------------------------------------------------------

const step = (key: string, state: StepState, label: string, body: TemplateResult) =>
  html`<li class=${state} data-try=${key} aria-current=${state === "now" ? "step" : nothing}><span class="mk" aria-hidden="true">${state === "done" ? "✓" : ""}</span><div><h3>${label}</h3>${body}</div></li>`;

export function tryView(): TemplateResult {
  const done = result(), here = page.phoneHere !== null, stray = strayCurve();
  const name = page.phoneHere?.device || lastPhone()?.device || "your phone";
  return html`<section class="try" aria-label="The chain on the screen">${chainView(done)}</section>
  <aside class="read try-side" aria-labelledby="try-title">
    <div class="try-head"><h2 id="try-title">Try it without a chain</h2><button type="button" class="btn small" data-act="try-close" @click=${close}>Close</button></div>
    <div class="scroll">
    <p>Scan the chain on this screen to see how splinelink works with your phone.</p>
    <ol class="steps">
      ${step("phone", here ? "done" : "now", "Pair your phone", !paired() ? pairCode()
        : html`<p>${here ? `Paired with ${name}. The splinelink page is open on the phone.` : `Paired with ${name}. Open the splinelink page on the phone.`}</p>`)}
      ${step("scan", done ? "done" : here ? "now" : "todo", "Scan the chain on this screen", page.phoneCamera
        ? html`<p>Hold the phone at a slight angle, with the whole chain in the picture. The phone takes the photo automatically.</p>`
        : done ? html`<p>To scan another shape, pose the chain again.</p>`
        : html`<p>Tap <b>Scan</b> on the phone and point the camera at this chain. The phone may ask for the card that comes with a chain. You don't need the card here.</p>`)}
      ${step("curve", done ? "done" : "todo", "See the curve", done
        ? html`<p>The blue line is the curve that the phone measured.</p>
          <div class="acts"><button type="button" class="btn" data-act="try-keep" @click=${() => keep(done.curve)}>Keep the curve</button></div>
          <p class="quiet">Keep the curve to try bringing it into CAD. Otherwise, it is deleted when you close this page.</p>`
        : html`<p>The phone sends the curve to this page, and the curve appears on the chain.</p>`)}
    </ol>
    <div role="status">${stray ? html`<div class="note warn" data-try-stray><b>${stray} doesn't match this chain</b>The curve was added to your other curves.
      If you scanned the chain on this screen, check for a reflection in the screen and scan the chain again.</div>` : nothing}</div>
    ${done ? html`<div class="try-next"><h3>Get a chain</h3>
      <p>The curve matches closely because a chain on a screen has no play in its joints. <a href="buy/#accuracy">See what to expect from a real chain</a>.</p>
      <div class="acts"><a class="btn" href="buy/">Buy a chain</a><a class="btn" href="print/">Print your own</a></div></div>` : nothing}
    </div>
  </aside>`;
}
