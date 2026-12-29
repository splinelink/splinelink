// The chain on the screen that can be posed (try-view.ts; D48, docs/screen-chain.md): its pins in units of the pitch,
// y down as on the screen, so that a pose is the same for a chain of any scale. A pin that is dragged tows the others,
// as a real chain on a table. And whether a curve from the phone is this pose, photographed.
//
// Pure: no page, no chain's sizes.

import type { Point } from "../core/types";

/** The least distance between pins that aren't neighbors, in pitches. It keeps the chain from crossing or touching
 * itself, and a bend at a pin under 52 degrees. The pipeline takes sharper ones on a chain that is laid down once, but
 * at 1.5 pitches the most bent poses lost pins in 14 of 72 simulated photos (docs/screen-chain.md, "Does it work?"). */
export const APART = 1.8;
/** The sharpest bend that leaves the pins either side APART. */
const MAX_BEND = 2 * Math.acos(APART / 2);
/** A drag goes in steps of this many pitches at most, so that the chain follows the way the pointer went. */
const STEP = 0.2;
/** Room round the pins, in pitches: the heads, and some page for the phone to see them against. */
const EDGE = 0.8;
/** A curve is the pose's if no pin is further off than this, in pitches (2 mm on a 13 mm pitch). Photos of a screen are
 * within 0.01 in simulation, but a lens that isn't known costs more, and nothing else on the way here looks like it. */
const MATCH = 0.15;
/** Pins a photo may have missed (a lamp in the screen's glass) and still be matched. */
const MISSED = 2;

export interface Box { width: number; height: number }

/** What a chain of `n` pins is posed in: room for it laid straight. */
export const boxFor = (n: number): Box => ({ width: n - 1 + 2 * EDGE, height: 0.64 * (n - 1) + 2 * EDGE });

// ---- the set poses ------------------------------------------------------------------------------------------------

const DEG = Math.PI / 180;
/** Each by how far the chain turns by the middle of its length `u`, 0 to 1: the turn at a pin, in degrees over the
 * pins that turn, and the angle that it starts at. The same shape for any number of pins. None looks the same turned
 * round: the S's second bend is the gentler one, so that a curve matches from one end only (matchPose). */
const SHAPES = {
  "S-curve": { start: -46, turn: (u: number) => (u < 0.5 ? 270 : 190) * Math.sin(2 * Math.PI * u) },
  Arc: { start: -95, turn: () => 190 },
  Hook: { start: 0, turn: (u: number) => (u < 0.4 ? 0 : 250) },
} as const;
export type PoseName = keyof typeof SHAPES;
export const POSE_NAMES = Object.keys(SHAPES) as PoseName[];

export function setPose(name: PoseName, n: number): Point[] {
  const { start, turn } = SHAPES[name];
  const pins: Point[] = [[0, 0]];
  let a = start * DEG;
  for (let k = 1; k < n; k++) {
    const [x, y] = pins[k - 1]!;
    pins.push([x + Math.cos(a), y + Math.sin(a)]);
    a += (turn((k - 0.5) / (n - 2)) / (n - 2)) * DEG;
  }
  const box = boxFor(n), [x0, x1, y0, y1] = extent(pins);
  return pins.map(([x, y]): Point => [x + (box.width - x0 - x1) / 2, y + (box.height - y0 - y1) / 2]);
}

const extent = (pins: readonly Point[]) => {
  const xs = pins.map((p) => p[0]), ys = pins.map((p) => p[1]);
  return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] as const;
};

// ---- dragging -----------------------------------------------------------------------------------------------------

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angle = (from: Point, to: Point) => Math.atan2(to[1] - from[1], to[0] - from[0]);
const turned = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Whether a chain can lie like this: every pin a pitch from the next, the others apart, all of it in the box. */
export function canLie(pins: readonly Point[], box: Box): boolean {
  const [x0, x1, y0, y1] = extent(pins), e = EDGE - 1e-6;
  if (x0 < e || y0 < e || x1 > box.width - e || y1 > box.height - e) return false;
  return pins.every((p, i) => pins.every((q, j) => j <= i || (j === i + 1 ? Math.abs(dist(p, q) - 1) < 1e-6 : dist(p, q) >= APART - 1e-6)));
}

/** The pose with pin `k` pulled to `to`, as far as the chain can follow: it stops at the box's edge, and where it would
 * bend too sharply or cross itself. */
export function drag(pose: readonly Point[], k: number, to: Point): Point[] {
  const box = boxFor(pose.length);
  let now = [...pose];
  const [fx, fy] = now[k]!;
  const n = Math.max(1, Math.ceil(dist([fx, fy], to) / STEP));
  for (let i = 1; i <= n; i++) {
    const next = inside(tow(now, k, [fx + ((to[0] - fx) * i) / n, fy + ((to[1] - fy) * i) / n]), box);
    if (!canLie(next, box)) break;
    now = next;
  }
  return now;
}

/** Pin `k` at `to`, and each pin on either side after it towed by the one before: along the line between them, but
 * turned from the last link by no more than a bend can be. */
function tow(pose: readonly Point[], k: number, to: Point): Point[] {
  const pins = [...pose];
  pins[k] = to;
  for (const way of [-1, 1]) {
    for (let i = k + way; i >= 0 && i < pins.length; i += way) {
      const lead = pins[i - way]!, before = pins[i - 2 * way];
      let a = angle(lead, pins[i]!);
      // Past the pin that is dragged, the first link on the second side turns from the one on the first.
      if (before) {
        const last = angle(before, lead);
        a = last + Math.max(-MAX_BEND, Math.min(MAX_BEND, turned(last, a)));
      }
      pins[i] = [lead[0] + Math.cos(a), lead[1] + Math.sin(a)];
    }
  }
  return pins;
}

/** Moved back into the box, whole. */
function inside(pins: Point[], box: Box): Point[] {
  const [x0, x1, y0, y1] = extent(pins);
  const by = (lo: number, hi: number, size: number) => Math.max(0, EDGE - lo) - Math.max(0, hi - (size - EDGE));
  const dx = by(x0, x1, box.width), dy = by(y0, y1, box.height);
  return dx || dy ? pins.map(([x, y]): Point => [x + dx, y + dy]) : pins;
}

// ---- the curve from the phone -------------------------------------------------------------------------------------

/** Puts a curve's points (mm, y up) on the pose they were photographed from. */
export type OnPose = (p: Point) => Point;

/** Whether the pins of a curve (mm, y up as the phone sends them) are this pose's: turned and moved, from either end,
 * but not mirrored or of another size. Null when they aren't. */
export function matchPose(pinsMm: readonly Point[], pitchMm: number, pose: readonly Point[]): OnPose | null {
  const missed = pose.length - pinsMm.length;
  if (missed < 0 || missed > MISSED || pinsMm.length < 3) return null;
  const down = ([x, y]: Point): Point => [x / pitchMm, -y / pitchMm];
  const seen = pinsMm.map(down);
  let best: { put: OnPose; off: number } | null = null;
  for (const at of [pose, [...pose].reverse()]) {
    for (const some of without(at, missed)) {
      const fit = rigid(seen, some);
      if (!best || fit.off < best.off) best = fit;
    }
  }
  return best && best.off <= MATCH ? (p) => best.put(down(p)) : null;
}

/** Every way to leave `k` of the pins out. */
function without(pins: readonly Point[], k: number): (readonly Point[])[] {
  if (k === 0) return [pins];
  return pins.flatMap((_, i) => without(pins.slice(i + 1), k - 1).filter((rest) => rest.length === pins.length - i - k)
    .map((rest) => [...pins.slice(0, i), ...rest]));
}

/** The turn and shift that bring `a` nearest to `b`, and how far off the worst point then is. */
function rigid(a: readonly Point[], b: readonly Point[]): { put: OnPose; off: number } {
  const mean = (ps: readonly Point[]): Point => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
  const [ax, ay] = mean(a), [bx, by] = mean(b);
  let dot = 0, cross = 0;
  a.forEach(([x, y], i) => {
    const [u, v] = [b[i]![0] - bx, b[i]![1] - by];
    dot += (x - ax) * u + (y - ay) * v;
    cross += (x - ax) * v - (y - ay) * u;
  });
  const t = Math.atan2(cross, dot), c = Math.cos(t), s = Math.sin(t);
  const put: OnPose = ([x, y]) => [bx + c * (x - ax) - s * (y - ay), by + s * (x - ax) + c * (y - ay)];
  return { put, off: Math.max(...a.map((p, i) => dist(put(p), b[i]!))) };
}
