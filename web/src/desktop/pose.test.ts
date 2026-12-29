import { describe, expect, it } from "vitest";
import type { Point } from "../core/types";
import { APART, boxFor, canLie, drag, matchPose, POSE_NAMES, setPose } from "./pose";

/** A pose as a phone would send it: mm, y up, turned and moved. */
const sent = (pose: readonly Point[], pitch = 13, turn = 0.7): Point[] => pose.map(([x, y]) => {
  const [u, v] = [x * pitch, -y * pitch], c = Math.cos(turn), s = Math.sin(turn);
  return [c * u - s * v + 40, s * u + c * v - 7];
});
const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Numbers that look random and are the same every time. */
function randoms(seed: number): () => number {
  let x = seed;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}

describe("the chain on the screen", () => {
  it("can lie in every set pose, with any number of pins that a chain has", () => {
    for (const n of [7, 10, 13, 14, 20, 40, 100]) for (const name of POSE_NAMES) expect(canLie(setPose(name, n), boxFor(n)), `${name}, ${n} pins`).toBe(true);
  });

  it("follows a pin that is dragged, and stays a chain", () => {
    const pose = setPose("S-curve", 13), [x, y] = pose[12]!;
    const next = drag(pose, 12, [x - 1, y - 0.5]);
    expect(far(next[12]!, [x - 1, y - 0.5])).toBeLessThan(1e-9);
    expect(canLie(next, boxFor(13))).toBe(true);
    expect(far(next[0]!, pose[0]!), "the far end hardly moves").toBeLessThan(0.7);
    expect(drag(pose, 4, pose[4]!)).toEqual(pose.map((p) => p.map((v) => expect.closeTo(v, 9))));
  });

  it("never crosses itself, bends too sharply or leaves the box, wherever it is dragged", () => {
    const rnd = randoms(7), box = boxFor(13);
    let pose = setPose("Arc", 13), moved = 0;
    for (let i = 0; i < 400; i++) {
      const k = Math.floor(rnd() * 13), to: Point = [rnd() * box.width * 1.4 - 2, rnd() * box.height * 1.4 - 2];
      const next = drag(pose, k, to);
      if (far(next[k]!, pose[k]!) > 0.1) moved++;
      pose = next;
      expect(canLie(pose, box)).toBe(true);
    }
    expect(moved, "the chain doesn't get stuck").toBeGreaterThan(200);
  });

  it("keeps bends at half of what the pipeline takes", () => {
    expect(2 * Math.acos(APART / 2) * (180 / Math.PI)).toBeLessThan(55);
  });
});

describe("the curve from the phone", () => {
  const pose = setPose("S-curve", 13);

  it("is the pose, turned and moved, from either end, at the phone's pitch", () => {
    const pins = sent(pose, 12.94);
    const on = matchPose(pins, 12.94, pose)!;
    pins.forEach((p, i) => expect(far(on(p), pose[i]!)).toBeLessThan(1e-9));
    const back = matchPose([...pins].reverse(), 12.94, pose)!;
    expect(far(back(pins[3]!), pose[3]!)).toBeLessThan(1e-9);
  });

  it("may be a little off, or a pin or two short", () => {
    const rnd = randoms(3), pins = sent(pose).map(([x, y]): Point => [x + rnd() - 0.5, y + rnd() - 0.5]);
    expect(matchPose(pins, 13, pose)).not.toBeNull();
    for (const gone of [[0], [5], [12], [4, 9]]) {
      const on = matchPose(pins.filter((_, i) => !gone.includes(i)), 13, pose)!;
      expect(far(on(pins[7]!), pose[7]!), `without ${gone.join(" and ")}`).toBeLessThan(0.1);
    }
    expect(matchPose(pins.slice(0, 10), 13, pose)).toBeNull();
  });

  it("fits a set pose from one end only: none looks the same turned round", () => {
    // Else the curve could be drawn on the chain's other side. Turned half round, a chain's bends come in the other
    // order and the other way: over the whole length they add up to the same only if they add up to nothing.
    for (const name of POSE_NAMES) {
      const p = setPose(name, 13), heading = (i: number) => Math.atan2(p[i + 1]![1] - p[i]![1], p[i + 1]![0] - p[i]![0]);
      const bends = Array.from({ length: 11 }, (_, i) => heading(i + 1) - heading(i)).map((a) => Math.atan2(Math.sin(a), Math.cos(a)));
      expect(Math.abs(bends.reduce((x, y) => x + y, 0)) * (180 / Math.PI), name).toBeGreaterThan(20);
    }
  });

  it("is not another pose, a mirrored one, another size or a longer chain", () => {
    const hook = setPose("Hook", 13);
    expect(matchPose(sent(hook), 13, hook)).not.toBeNull();
    expect(matchPose(sent(hook.map(([x, y]) => [x, -y])), 13, hook)).toBeNull();
    for (const a of POSE_NAMES) for (const b of POSE_NAMES) if (a !== b) expect(matchPose(sent(setPose(a, 13)), 13, setPose(b, 13))).toBeNull();
    expect(matchPose(sent(pose, 13 * 1.1), 13, pose)).toBeNull();
    expect(matchPose(sent(setPose("S-curve", 14)), 13, pose)).toBeNull();
    const pulled = drag(pose, 0, [pose[0]![0] + 1.5, pose[0]![1] - 1]);
    expect(matchPose(sent(pulled), 13, pose)).toBeNull();
  });
});
