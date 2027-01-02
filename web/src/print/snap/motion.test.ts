// The moving picture of the snap: nothing in it jumps, each link is put on the way that it goes on, and the end pin comes
// whenever it is asked for. That nothing passes through anything is checked on the link's mesh (tests/test_site_renders.py).
import { expect, test } from "vitest";
import { advance, finish, LIES, picture, pinsOf, PITCH, SNAP, START, T, way, type Part, type State } from "./motion";

const REACH = 90, FRAME = 1 / 60;

/** Runs it at 60 pictures a second until `stop`, asking for the end pin at `ask` seconds; `each` sees every two pictures in a row. */
function run(ask: number, seconds: number, each: (was: State, now: State) => void = () => {}): State {
  let s = START, asked = false;
  for (let t = 0; t < seconds; t += FRAME) {
    const was = s;
    if (!asked && t >= ask) {
      s = finish(s);
      asked = true;
    }
    s = advance(s, FRAME);
    each(was, s);
  }
  return s;
}

/** How far the parts that are in both pictures moved, and whether a part came or went where it can be seen. Parts are told
 * by where they are: the nearest of the same kind. */
function jump(a: State, b: State): number {
  const near = (p: Part, all: Part[]) => Math.min(...all.filter((q) => q.kind === p.kind)
    .map((q) => Math.hypot(q.x - p.x, q.y - p.y) + Math.abs(q.heading - p.heading) * Math.PI / 180 * PITCH), Infinity);
  const [p, q] = [picture(a, REACH).parts, picture(b, REACH).parts];
  const inSight = (x: Part) => Math.hypot(x.x, x.y) < 40;
  return Math.max(...p.filter(inSight).map((x) => near(x, q)), ...q.filter(inSight).map((x) => near(x, p)));
}

test("nothing jumps: through two links and into the next, and whenever the end pin is asked for", () => {
  let most = 0;
  run(Infinity, 3 * T.end, (a, b) => { most = Math.max(most, jump(a, b)); });
  for (let ask = 0; ask < 2 * T.end; ask += 0.3) run(ask, ask + 12, (a, b) => { most = Math.max(most, jump(a, b)); });
  expect(most).toBeLessThan(3.5);          // mm in a 60th of a second
});

test("the marks fade: none of them appears at once", () => {
  for (const ask of [Infinity, 1.5, 2.6, 3.8, 5]) {
    run(ask, 14, (a, b) => {
      const [p, q] = [picture(a, REACH), picture(b, REACH)];
      for (const k of ["cross", "opening", "turn", "push"] as const) expect(Math.abs(p[k] - q[k]), `${k} at ${b.t}`).toBeLessThan(0.3);
    });
  }
});

test("each link adds a pitch, and the chain runs out of sight without more to draw", () => {
  const a = picture({ ...START, links: 2, t: 0 }, REACH), b = picture({ ...START, links: 1, t: T.end - 1e-9 }, REACH);
  const where = (ps: Part[]) => ps.map((p) => `${p.kind} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.heading.toFixed(3)}`).sort();
  // The link that has just gone on is now the chain's; the next one is still out of the picture.
  expect(where(b.parts)).toEqual(where(a.parts.slice(0, -1)));
  const long = picture({ ...START, links: 500 }, REACH).parts;
  expect(long.length).toBeLessThan(12);
  expect(long.some((p) => p.kind === "start")).toBe(false);
});

test("a link goes in folded back, its pin pointing at the hook, and is straight only once it is in", () => {
  const link = (t: number) => {
    const p = picture({ ...START, links: 3, t }, REACH), q = p.parts.at(-1)!, [x, y] = way(q.heading);
    return { ...p, away: Math.hypot(q.x, q.y), aside: Math.abs(q.x * y - q.y * x), heading: q.heading };
  };
  for (let t = 0; t < T.in; t += FRAME) {
    const p = link(t);
    expect(p.aside).toBeLessThan(1e-9);
    if (p.fold < SNAP.joined - 1e-9) expect(p.away).toBeGreaterThanOrEqual(SNAP.meets - 1e-9);
    if (p.fold > 1e-9 && p.fold < SNAP.folded - 1e-9 && t < T.folded) expect(p.away).toBeCloseTo(SNAP.turns);
  }
  expect(link(T.in).away).toBeCloseTo(0);
  expect(link(T.in).heading - LIES).toBeCloseTo(SNAP.joined);
  expect(link(T.straight).heading).toBeCloseTo(LIES);
});

test("the end pin: a link not yet pushed makes way for it, one that is goes on first, and then the picture stays", () => {
  const early = run(T.turns + 0.5, 30), late = run(T.push + 0.1, 30);
  expect([early.phase, pinsOf(early)]).toEqual(["done", 2]);
  expect([late.phase, pinsOf(late)]).toEqual(["done", 3]);
  for (const s of [early, late]) {
    const end = picture(s, REACH).parts.filter((p) => p.kind === "end");
    expect(end).toHaveLength(1);
    expect(Math.hypot(end[0]!.x, end[0]!.y)).toBeCloseTo(0);
    expect(finish(s)).toBe(s);
  }
});
