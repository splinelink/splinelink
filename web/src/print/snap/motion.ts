// The moving picture on /print/ of how the chain snaps together (demo.ts): where every part is at any moment. Links are
// added one after another for as long as it is watched, so the chain grows off the side of the picture, until the
// person asks for the end pin.
//
// What it has to show: a link goes on only folded back, its pin pointing into the opening of the hook. So each link
// comes in line with the chain first, meets the side of the hook and doesn't go in; then it turns about the hook, its pin
// pointing at it all the way, until it is folded; and goes in. SNAP's numbers are the link's own (docs/snap-chain.md,
// *Snapping together*), and tests/test_site_renders.py holds them against its mesh: nothing passes through anything.
//
// Pure, in mm on the table: x right, y away from the eye, angles counterclockwise seen from above. The open hook of the
// chain is at the origin whenever a link comes.

import { clamp, ease } from "../../opening/motion";

export const PITCH = 13;
export const SNAP = {
  /** How far the pin is from its place in the hook where a straight link meets the hook's side, and while it turns. */
  meets: 7.5, turns: 12,
  /** How far back the link is folded as it goes in, and where the joint stops once it is in, degrees from straight. */
  folded: 135, joined: 127,
};
/** The way the chain lies: from its open hook towards the start link, degrees. */
export const LIES = 12;

/** One link, seconds: it has met the hook, turns, is folded, is pushed, is in, unfolds, the chain moves on. */
export const T = { meets: 1.0, turns: 2.0, folded: 3.5, push: 4.1, goes: 4.45, in: 4.6, unfolds: 5.0, moves: 5.5, straight: 6.0, moved: 6.5, end: 6.8 };
/** The end pin: it stands before the hook, is pushed, is in, and the picture stays. */
const E = { there: 0.9, push: 1.3, goes: 1.65, in: 1.8, end: 2.3 };
/** How long a link that wasn't in yet takes to leave, when the end pin is asked for. */
const LEAVES = 0.6;
/** Where a part comes from and goes to: out of the picture. */
const FAR = 60;

export interface State {
  /** The links that are on, past the start link. */
  links: number;
  phase: "link" | "leaves" | "end" | "done";
  /** Seconds into the link; it stays where it was as that link leaves. */
  t: number;
  /** Seconds into any other phase. */
  since: number;
  /** The end pin was asked for as a link was going in: it is next. */
  asked: boolean;
}
export const START: State = { links: 0, phase: "link", t: 0, since: 0, asked: false };

export function advance(s: State, dt: number): State {
  if (s.phase === "link") {
    const t = s.t + dt;
    if (t < T.end) return { ...s, t };
    return { ...s, links: s.links + 1, t: s.asked ? 0 : t - T.end, phase: s.asked ? "end" : "link" };
  }
  const since = s.since + dt;
  if (s.phase === "leaves" && since >= LEAVES) return { ...s, phase: "end", since: 0 };
  if (s.phase === "end" && since >= E.end) return { ...s, phase: "done", since };
  return { ...s, since };
}

/** The end pin, please. A link that isn't going in yet leaves for it; one that is, is put on first. */
export function finish(s: State): State {
  if (s.phase !== "link") return s;
  return s.t < T.push ? { ...s, phase: "leaves", since: 0 } : { ...s, asked: true };
}

/** How many pins the chain has: the start link's, each link's and the end pin's. */
export const pinsOf = (s: State) => 1 + s.links + (s.phase === "done" ? 1 : 0);

export interface Part { kind: "start" | "link" | "end"; x: number; y: number; heading: number }
export interface Picture {
  parts: Part[];
  /** How clearly each mark shows, 0 to 1: that the link doesn't go in straight, the hook's opening, the way to turn, the way to push. */
  cross: number; opening: number; turn: number; push: number;
  /** How far the link is folded, degrees. */
  fold: number;
  /** Which of the page's steps this is, from 0. */
  step: number;
}

/** A value that goes from each [time, value] to the next, starting and ending each stretch gently. */
function along(t: number, ...keys: readonly (readonly [number, number])[]): number {
  let [from, v] = keys[0]!;
  for (const [to, next] of keys.slice(1)) {
    if (t < to) return v + (next - v) * ease((t - from) / (to - from));
    [from, v] = [to, next];
  }
  return v;
}
/** In the hook from where it starts to spring: quicker and quicker, then there. */
const springs = (t: number, from: number, to: number, mm: number) => mm * (1 - clamp((t - from) / (to - from)) ** 2);

export const way = (deg: number): [number, number] => [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
/** How far the pin is when the hook starts to open. */
const OPENS = 5.5;

/** Everything in the picture; `reach`: how far along the chain it can be seen, mm. */
export function picture(s: State, reach: number): Picture {
  const { t, phase } = s, link = phase === "link" || phase === "leaves", [cx, cy] = way(LIES);
  const moved = link ? along(t, [T.moves, 0], [T.moved, PITCH]) : 0;
  const parts: Part[] = [];
  // The chain, from the link with the open hook: each link's pin is a pitch further on than its hook.
  for (let j = 0; j <= s.links; j++) {
    const at = moved + PITCH * (j + 1);
    if (at - 2 * PITCH > reach) break;
    parts.push({ kind: j === s.links ? "start" : "link", x: at * cx, y: at * cy, heading: LIES });
  }

  let fold = 0, leaving = 1;
  if (link) {
    fold = along(t, [T.turns, 0], [T.folded, SNAP.folded], [T.goes, SNAP.folded], [T.in, SNAP.joined], [T.unfolds, SNAP.joined], [T.straight, 0]);
    let away = t < T.goes
      ? along(t, [0, FAR], [T.meets, SNAP.meets], [T.meets + 0.22, SNAP.meets + 1.8], [T.meets + 0.45, SNAP.meets], [T.turns, SNAP.turns], [T.push, SNAP.turns], [T.goes, OPENS])
      : springs(t, T.goes, T.in, OPENS);
    if (phase === "leaves") {
      leaving = 1 - ease(s.since / (LEAVES / 2));
      away += FAR * ease(s.since / LEAVES);
    }
    const heading = LIES + fold, [hx, hy] = way(heading);
    parts.push({ kind: "link", x: moved * cx - away * hx, y: moved * cy - away * hy, heading });
  } else {
    const e = s.since, [hx, hy] = way(LIES + SNAP.folded);
    const away = e < E.goes ? along(e, [0, FAR], [E.there, SNAP.turns], [E.push, SNAP.turns], [E.goes, OPENS]) : springs(e, E.goes, E.in, OPENS);
    parts.push({ kind: "end", x: -away * hx, y: -away * hy, heading: LIES + SNAP.folded });
  }

  const e = phase === "end" ? s.since : 0;
  return {
    parts, fold,
    cross: link ? leaving * along(t, [T.meets - 0.1, 0], [T.meets + 0.1, 1], [T.turns - 0.1, 1], [T.turns + 0.25, 0]) : 0,
    turn: link ? leaving * along(t, [T.turns - 0.35, 0], [T.turns, 1], [T.folded, 1], [T.folded + 0.3, 0]) : 0,
    opening: link ? Math.max(1 - leaving, along(t, [T.turns - 0.35, 0], [T.turns, 1], [T.goes - 0.1, 1], [T.in, 0]))
      : phase === "end" ? along(e, [0, s.asked ? 0 : 1], [0.3, 1], [E.goes - 0.1, 1], [E.in, 0]) : 0,
    push: link ? leaving * along(t, [T.folded, 0], [T.folded + 0.25, 1], [T.goes - 0.1, 1], [T.in, 0])
      : along(e, [E.there - 0.3, 0], [E.there, 1], [E.goes - 0.1, 1], [E.in, 0]),
    step: !link || phase === "leaves" ? 3 : t < T.folded ? 0 : t < T.unfolds ? 1 : 2,
  };
}
