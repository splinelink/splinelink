import { describe, expect, it } from "vitest";
import { linkValue, type ChainLink } from "../pipeline/chainlink";
import { MemoryStore } from "../relay/store";
import { dropUnreadable, reportsUseChain } from "./use-chain";

const PRESETS = { snap: { pitch_mm: 13, half_width_mm: 4.39 }, oring: { pitch_mm: 10, half_width_mm: 4 } };
const value = (l: ChainLink) => linkValue(l, PRESETS);
const wizard = value({ base: "snap", pitch_mm: 12.94, half_width_mm: 4.41 });

describe("the wizard's chain reported back by the phone", () => {
  it("is the same chain with the phone's colours added, or its pins when the wizard gave none", () => {
    expect(reportsUseChain(wizard, wizard, PRESETS)).toBe(true);
    expect(reportsUseChain(wizard, value({ base: "snap", pitch_mm: 12.94, half_width_mm: 4.41, fiducial_shade: "dark", gray_channel: "b" }), PRESETS)).toBe(true);
    expect(reportsUseChain(wizard, value({ base: "snap", pitch_mm: 12.94, half_width_mm: 4.41, n_pins: 24 }), PRESETS)).toBe(true);
    expect(reportsUseChain(wizard, `#cal=${wizard}`, PRESETS), "a whole address").toBe(true);
  });

  it("has the pins the wizard gave: a phone still on another count has not taken it", () => {
    const presets = { snap: { ...PRESETS.snap, n_pins: 13 } };
    const pins = (n_pins?: number) => value({ base: "snap", pitch_mm: 12.94, ...(n_pins !== undefined ? { n_pins } : {}) });
    expect(reportsUseChain(pins(15), pins(15), presets)).toBe(true);
    expect(reportsUseChain(pins(15), pins(13), presets)).toBe(false);
    expect(reportsUseChain(pins(15), pins(), presets)).toBe(false);
    expect(reportsUseChain(pins(13), pins(), presets)).toBe(true);
  });

  it("takes a pin diameter left out as the base's", () => {
    const noWidth = value({ base: "snap", pitch_mm: 12.94 });
    expect(reportsUseChain(noWidth, value({ base: "snap", pitch_mm: 12.94, half_width_mm: 4.39 }), PRESETS)).toBe(true);
    expect(reportsUseChain(value({ base: "snap", pitch_mm: 12.94, half_width_mm: 4.39 }), noWidth, PRESETS)).toBe(true);
    expect(reportsUseChain(noWidth, value({ base: "snap", pitch_mm: 12.94, half_width_mm: 4.41 }), PRESETS)).toBe(false);
  });

  it("is not another pitch, pin diameter or base", () => {
    expect(reportsUseChain(wizard, value({ base: "snap", pitch_mm: 12.941, half_width_mm: 4.41 }), PRESETS)).toBe(false);
    expect(reportsUseChain(wizard, value({ base: "snap", pitch_mm: 12.94, half_width_mm: 4.4 }), PRESETS)).toBe(false);
    expect(reportsUseChain(value({ base: "oring", pitch_mm: 10 }), value({ base: "snap", pitch_mm: 13 }), PRESETS)).toBe(false);
  });

  it("is not a preset's numbers (null), nothing stored, or a link this build can't read", () => {
    expect(reportsUseChain(wizard, null, PRESETS)).toBe(false);
    expect(reportsUseChain(null, wizard, PRESETS)).toBe(false);
    expect(reportsUseChain(wizard, wizard.replace(/k=.$/, "k=0"), PRESETS), "a bad check character").toBe(false);
    expect(reportsUseChain(wizard, wizard, { oring: PRESETS.oring }), "a base this build doesn't know").toBe(false);
  });
});

it("a stored chain this build can't read is forgotten, such as one from before launch (half the pin diameter, h=)", () => {
  const store = new MemoryStore(), keys = ["phone-chain", "use-chain"];
  const kept = (phone: string | null, use: string | null) => {
    for (const [key, v] of [["phone-chain", phone], ["use-chain", use]] as const) v === null ? store.remove(key) : store.set(key, v);
    dropUnreadable(store, keys, PRESETS);
    return keys.map((k) => store.get(k));
  };
  expect(kept("1;base=snap;p=12.987;h=4.39;k=k", "1;base=snap;p=12.94;h=4.44;k=l")).toEqual([null, null]);
  expect(kept("nonsense", null)).toEqual([null, null]);
  expect(kept(wizard, wizard)).toEqual([wizard, wizard]);
  expect(kept("", null), "the design's own numbers").toEqual(["", null]);
});
