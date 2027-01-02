// Trying the site without a chain (D48; docs/screen-chain.md): a chain on this screen, posed here (pose.ts), scanned
// with the phone as a real one is. This is its state and what changes it; try-view.ts draws it.
//
// It is open while the address ends in #try, so that a link opens it, Back closes it and a reload keeps it. The curve
// that comes back is told from any other by its shape, the pose's, so the phone says nothing new. It is an ordinary
// curve in the list, called "Test curve", and deleted on leaving, here and on the phone, unless the person keeps it.

import type { Point } from "../core/types";
import { chainSpec, presetKey } from "../phone/settings";
import type { ChainLook } from "../drawing/chain-art";
import { parseLink } from "../pipeline/chainlink";
import type { Curve } from "../relay/messages";
import { readJson } from "../relay/store";
import { $ } from "../ui/dom";
import { matchPose, setPose, type OnPose } from "./pose";
import { FUSION, PHONE_CHAIN_KEY, PHONE_DESIGN_KEY, ids, page, paired, refresh, selection, store, toast } from "./state";

const HASH = "#try";
/** The test curves not kept: deleted on leaving, or by the next visit when the page was closed instead. */
const TESTS_KEY = "test-curves";
/** What the list and the phone call one. */
const NAME = "Test spline";
/** The earlier poses kept: a photo of one may still be on its way when the chain is moved again. */
const EARLIER = 5;

/** The chain as posed; null for the first set pose, whatever the phone's chain has for pins. */
let posed: Point[] | null = null;
let earlier: Point[][] = [];
/** A curve that came meanwhile and isn't of the chain on the screen: its photo's name. */
let stray: string | null = null;

// ---- the chain ----------------------------------------------------------------------------------------------------

/** The chain to draw: the paired phone's design, pins and colors, since it looks for those; else the default chain.
 * null before the presets are in. */
export function screenChain(): (ChainLook & { n_pins: number }) | null {
  const { chains } = page;
  if (!Object.keys(chains).length) return null;
  const link = paired() ? store.get(PHONE_CHAIN_KEY) : null;
  if (link) {
    try {
      const c = parseLink(link, chains), spec = chains[c.base]!;
      return chainSpec(chains, c.base, c.n_pins ?? spec.n_pins, c.fiducial_shade);
    } catch { /* a chain this build cannot read: the default */ }
  }
  return chains[presetKey(chains, (paired() && store.get(PHONE_DESIGN_KEY)) || "")] ?? null;
}

/** The pose of a chain of `n` pins. */
export function pose(n: number): Point[] {
  if (posed?.length !== n) posed = setPose("S-curve", n);
  return posed;
}

/** The chain put another way. */
export function putPose(next: Point[]): void {
  posed = next;
}

/** Before the chain is moved: its pose may be on a photo already. */
export function keepPose(): void {
  if (posed) earlier = [posed, ...earlier].slice(0, EARLIER);
}

// ---- the curve ----------------------------------------------------------------------------------------------------

const tests = (): string[] => readJson<unknown[]>(store, TESTS_KEY, []).filter((id): id is string => typeof id === "string");
const saveTests = (all: readonly string[]) => void (all.length ? store.set(TESTS_KEY, JSON.stringify(all)) : store.remove(TESTS_KEY));

/** A new curve from the phone while this is open (link.ts): whether it is of the chain on the screen. */
export function isTestCurve(c: Curve): boolean {
  if (!page.trying) return false;
  const was = [...(posed ? [posed] : []), ...earlier].find((p) => matchPose(c.pins_mm, c.chain.pitch_mm, p));
  if (!was) {
    stray = c.photo;
    return false;
  }
  posed = was;                             // moved since: back as it was photographed
  stray = null;
  saveTests([c.id, ...tests()]);
  page.inbox.setName(c.id, NAME);
  return true;
}

export const strayCurve = (): string | null => stray;

/** The newest test curve of the chain as it is posed now, and how it lies on it. */
export function result(): { curve: Curve; on: OnPose } | null {
  if (!posed) return null;
  const all = tests();
  for (const curve of page.inbox.curves) {
    const on = all.includes(curve.id) ? matchPose(curve.pins_mm, curve.chain.pitch_mm, posed) : null;
    if (on) return { curve, on };
  }
  return null;
}

// ---- coming and going ---------------------------------------------------------------------------------------------

/** Follow the address: main.ts at the start, and whenever what is after its # changes. */
export function wireTry(): void {
  if (FUSION) return;
  page.trying = location.hash === HASH;
  if (!page.trying) deleteTests();         // left by closing the page
  addEventListener("hashchange", () => {
    if (location.hash === HASH) open();
    else close();
  });
}

function open(): void {
  if (page.trying) return;
  page.trying = true;
  refresh();
  scrollTo(0, 0);
  $("main").focus({ preventScroll: true });
}

/** Leave, if it is open. */
export function close(): void {
  const said = leave();
  if (said) toast(said);
}

/** The same, giving the words for a toast, if any, to a caller with more to say. The test curves go with it. */
export function leave(): string {
  if (!page.trying) return "";
  if (location.hash === HASH) history.replaceState(history.state, "", location.pathname + location.search);
  page.trying = false;
  posed = null;
  earlier = [];
  stray = null;
  const gone = deleteTests();
  selection.keepIn(ids());
  refresh();
  $("main").focus({ preventScroll: true });
  return gone ? (gone === 1 ? "Deleted the test spline." : `Deleted ${gone} test splines.`) : "";
}

/** Keep the curve, as any other, and leave to it. */
export function keep(c: Curve): void {
  saveTests(tests().filter((id) => id !== c.id));
  selection.pick(c.id, Date.now());
  close();
}

/** Here at once; the phone hears of it now, or when it next meets this page. */
function deleteTests(): number {
  const here = tests().filter((id) => ids().includes(id));
  for (const id of here) page.inbox.remove(id);
  saveTests([]);
  return here.length;
}
