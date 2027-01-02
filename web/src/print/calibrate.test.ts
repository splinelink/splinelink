import { describe, expect, it } from "vitest";
import { parseLink } from "../pipeline/chainlink";
import { calibrate, cardLink, readMm, readWidths, type CalipersText, type Design } from "./calibrate";

// data/chain-snap.yaml's numbers.
const SNAP: Design = { base: "snap", pitch_mm: 13, half_width_mm: 4.39, rim_mm: 8.79 };
const PRESETS = { snap: { pitch_mm: 13, half_width_mm: 4.39 } };
const typed = (t: Partial<CalipersText>): CalipersText => ({ rims: "10", outside: "", inside: "", widths: "", ...t });

describe("readMm and readWidths", () => {
  it("reads a point or a comma, blank as null, words as NaN", () => {
    expect(readMm(" 12.94 ")).toBe(12.94);
    expect(readMm("12,94")).toBe(12.94);
    expect(readMm(".5")).toBe(0.5);
    expect(readMm("")).toBeNull();
    expect(readMm("12.9.4")).toBeNaN();
    expect(readMm("-3")).toBeNaN();
  });
  it("splits widths on spaces, new lines and semicolons; a comma is a decimal point", () => {
    expect(readWidths("8.84\n8,95 8.9;8.87").values).toEqual([8.84, 8.95, 8.9, 8.87]);
    expect(readWidths("8.84 abc")).toEqual({ values: [8.84], bad: "abc" });
    expect(readWidths("  ").values).toEqual([]);
  });
});

describe("calibrate: the owner's chain (docs/snap-chain.md, 2026-11-30)", () => {
  it("both spans over 10 rims: pitch 12.94 (12.939), rims 8.71 across, nothing to note", () => {
    const r = calibrate(typed({ outside: "125.16", inside: "107.74" }), SNAP);
    if (!r.ok) throw new Error(r.error);
    expect(r.method).toBe("spans");
    expect(r.pitch_raw_mm).toBeCloseTo(12.9389, 4);
    expect(r.pitch_mm).toBe(12.94);
    expect(r.rim_mm).toBeCloseTo(8.71, 6);
    expect(r.half_width_mm).toBeUndefined();
    expect(r.notes).toEqual([]);
  });
  it("the outside span alone: (125.25 - 8.79) / 9 = 12.940, with a note about the rim", () => {
    const r = calibrate(typed({ outside: "125.25" }), SNAP);
    if (!r.ok) throw new Error(r.error);
    expect(r.method).toBe("outside");
    expect(r.pitch_raw_mm).toBeCloseTo(12.94, 6);
    expect(r.notes.join(" ")).toMatch(/0\.011 mm/);
  });
  it("8 widths averaging 8.889 mm: pin diameter 8.89", () => {
    const widths = "8.84 8.86 8.88 8.89 8.90 8.91 8.93 8.90";   // mean 8.88875, spread 0.09
    const r = calibrate(typed({ outside: "125.16", inside: "107.74", widths }), SNAP);
    if (!r.ok) throw new Error(r.error);
    expect(r.widths?.n).toBe(8);
    expect(r.half_width_mm).toBe(4.445);
    expect(r.notes).toEqual([]);
  });
  it("makes the owner's card link", () => {
    const r = calibrate(typed({ outside: "125.16", inside: "107.74", widths: "8.88" }), SNAP);
    if (!r.ok) throw new Error(r.error);
    expect(cardLink(r, SNAP, PRESETS)).toEqual({ url: "https://splinelink.com/phone/#cal=1;base=snap;p=12.94;d=8.88;k=5" });
    const link = parseLink("1;base=snap;p=12.94;d=8.88;k=5", PRESETS);
    expect([link.pitch_mm, link.half_width_mm]).toEqual([12.94, 4.44]);
  });
  it("leaves the pin diameter out of the link when no widths were given", () => {
    const r = calibrate(typed({ outside: "125.25" }), SNAP);
    if (!r.ok) throw new Error(r.error);
    expect(cardLink(r, SNAP, PRESETS)).toEqual({ url: "https://splinelink.com/phone/#cal=1;base=snap;p=12.94;k=m" });
    expect(cardLink(r, SNAP, PRESETS, "../phone/")).toEqual({ url: "../phone/#cal=1;base=snap;p=12.94;k=m" });
    // The chain's colours, when not the design's light rims read in gray, go in the link too.
    const orange = cardLink(r, SNAP, PRESETS, undefined, { shade: "dark", channel: "b" });
    expect("url" in orange && orange.url).toMatch(/#cal=1;base=snap;p=12\.94;shade=dark;ch=b;k=.$/);
    expect(cardLink(r, SNAP, PRESETS, undefined, { shade: "light", channel: "luma" })).toEqual(cardLink(r, SNAP, PRESETS));
  });
});

describe("calibrate: what it refuses and notes", () => {
  it("asks for the rims and the outside span", () => {
    expect(calibrate(typed({ rims: "", outside: "125" }), SNAP)).toMatchObject({ ok: false, field: "rims" });
    expect(calibrate(typed({ rims: "1", outside: "125" }), SNAP)).toMatchObject({ ok: false, field: "rims" });
    expect(calibrate(typed({ rims: "9.5", outside: "125" }), SNAP)).toMatchObject({ ok: false, field: "rims" });
    expect(calibrate(typed({}), SNAP)).toMatchObject({ ok: false, field: "outside" });
    expect(calibrate(typed({ outside: "abc" }), SNAP)).toMatchObject({ ok: false, field: "outside" });
    expect(calibrate(typed({ outside: "100", inside: "100" }), SNAP)).toMatchObject({ ok: false, field: "inside" });
    expect(calibrate(typed({ outside: "125.16", inside: "x" }), SNAP)).toMatchObject({ ok: false, field: "inside" });
  });
  it("readings in inches: says so, with one span or both", () => {
    const both = calibrate(typed({ outside: "4.928", inside: "4.242" }), SNAP), one = calibrate(typed({ outside: "4.931" }), SNAP);
    expect(both).toMatchObject({ ok: false, field: "outside", error: "These readings look like inches. Set the calipers to millimeters and measure again." });
    expect(one).toMatchObject({ ok: false, field: "outside", error: "This reading looks like inches. Set the calipers to millimeters and measure again." });
  });
  it("a miscounted rim: with both spans the rims' own size gives it away, however many are missed", () => {
    // 10 rims' spans typed with 11 counted: (125.16 + 107.74) / 20 = 11.645.
    const r = calibrate(typed({ rims: "11", outside: "125.16", inside: "107.74" }), SNAP);
    expect(r).toMatchObject({ ok: false, field: "rims" });
    if (!r.ok) expect(r.error).toBe("These readings give a pitch of 11.645 mm, but the rims measure 8.71 mm across, which is the size of the design's rims. "
      + "Count the rims again, because 10 rims would fit these readings.");
    const far = calibrate(typed({ rims: "6", outside: "125.16", inside: "107.74" }), SNAP);
    expect(far).toMatchObject({ ok: false, field: "rims", error: expect.stringContaining("because 10 rims") });
  });
  it("a miscounted rim with the outside span alone could be a scaled chain: a warning with the count that fits", () => {
    const r = calibrate(typed({ rims: "11", outside: "125.16" }), SNAP);
    if (!r.ok) throw new Error(r.error);
    expect(r.scaleNote).toBe("This chain is 90% of the model's size. If you didn't scale the print, count the rims again, because 10 rims would fit this reading.");
    expect(r.notes[0]).toBe(r.scaleNote);
  });
  it("a chain printed at another scale: its size said, its rims and widths judged at that size, and a card made", () => {
    // 150%: 9 pitches of 19.5 mm, rims 13.185 mm across.
    const both = calibrate(typed({ outside: "188.69", inside: "162.32", widths: "13.2" }), SNAP), one = calibrate(typed({ outside: "188.69" }), SNAP);
    if (!both.ok || !one.ok) throw new Error("refused");
    expect(both).toMatchObject({ pitch_mm: 19.5, half_width_mm: 6.6 });
    expect(both.notes).toEqual(["This chain is 150% of the model's size. If you didn't scale the print, check both readings and the number of rims."]);
    expect(both.scale).toBeCloseTo(1.5, 3);
    expect(one.pitch_mm).toBe(19.5);                             // its rims are 150% of the design's too
    expect(one.notes.join(" ")).toMatch(/assumes that the rims are 13\.1[89] mm across/);
    expect(cardLink(both, SNAP, PRESETS)).toEqual({ url: "https://splinelink.com/phone/#cal=1;base=snap;p=19.5;d=13.2;k=v" });
    expect(calibrate(typed({ outside: "188.69", widths: "8.8" }), SNAP)).toMatchObject({ ok: false, field: "widths" });
  });
  it("a pitch that no chain has is refused, with its size", () => {
    const r = calibrate(typed({ outside: "20" }), SNAP);
    expect(r).toMatchObject({ ok: false, field: "outside" });
    if (!r.ok) expect(r.error).toMatch(/which is 16% of the design pitch of 13 mm\. splinelink can measure with a chain from 25% to 400% of the model's size\. Check the reading/);
  });
  it("notes a rim far from the design's (the jaws on the wrong edges)", () => {
    // An inside span 2 mm long (the inner jaws not on the facing edges): the rims come out 7.71 mm.
    const r = calibrate(typed({ outside: "125.16", inside: "109.74" }), SNAP);
    if (!r.ok) throw new Error(r.error);
    expect(r.rim_mm).toBeCloseTo(7.71, 6);
    expect(r.notes.join(" ")).toMatch(/7\.71 mm across/);
  });
  it("notes a pitch more than 1% off, but still makes the card", () => {
    const r = calibrate(typed({ outside: "124.36", inside: "106.94" }), SNAP);   // 12.85, 1.15% under
    if (!r.ok) throw new Error(r.error);
    expect(r.pitch_mm).toBe(12.85);
    expect(r.notes.join(" ")).toMatch(/1\.2% under/);
    expect("url" in cardLink(r, SNAP, PRESETS)).toBe(true);
  });
  it("refuses widths that aren't numbers or are far from the design, and notes a wide spread", () => {
    expect(calibrate(typed({ outside: "125.25", widths: "8.9 oops" }), SNAP)).toMatchObject({ ok: false, field: "widths" });
    expect(calibrate(typed({ outside: "125.25", widths: "4.4 4.5" }), SNAP)).toMatchObject({ ok: false, field: "widths" });
    const r = calibrate(typed({ outside: "125.25", widths: "8.6 9.0" }), SNAP);
    if (!r.ok) throw new Error(r.error);
    expect(r.half_width_mm).toBe(4.4);
    expect(r.notes.join(" ")).toMatch(/differ by 0\.40 mm/);
  });
});
