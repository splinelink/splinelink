import { describe, expect, it } from "vitest";
import { ChainLinkError, parseLink } from "../pipeline/chainlink";
import { typedChain } from "./calibration";
import { cardErrorText, typedErrorText } from "./card-error";

const PRESETS = { snap: { pitch_mm: 13, half_width_mm: 4.39 } };
const refusal = (fn: () => unknown): ChainLinkError => {
  try {
    fn();
  } catch (e) {
    if (e instanceof ChainLinkError) return e;
  }
  throw new Error("not refused");
};
const READ_AGAIN = "splinelink couldn't read this chain card. Scan the card again, or enter the pitch in Settings.";

describe("a chain card that can't be used", () => {
  it("says one thing for every kind of damage, with the reason in debug mode only", () => {
    for (const bad of ["#cal=%zz", "#cal=x", "#cal=1;base=snap", "#cal=1;base=snap;p=12.987;d=8.78;k=q", "#nothing"]) {
      const e = refusal(() => parseLink(bad, PRESETS));
      expect(cardErrorText(e), bad).toBe(READ_AGAIN);
      expect(cardErrorText(e, true)).toBe(`${READ_AGAIN} (${e.message})`);
    }
  });

  it("says what to do with a card of another version: one from before launch gave half the pin diameter (h=)", () => {
    const words = "This chain card was made for another version of splinelink. Reload the page, then scan the card again. "
      + "If the card still can't be read, make a new card or calibrate the chain again.";
    for (const other of ["#cal=1;base=snap;p=12.987;h=4.39;k=k", "#cal=1;base=snap;p=13;zz=1;k=x"]) {
      expect(cardErrorText(refusal(() => parseLink(other, PRESETS))), other).toBe(words);
    }
  });

  it("asks to reload the page for a card made by a newer version", () => {
    expect(cardErrorText(refusal(() => parseLink("#cal=9;base=snap;p=12.987;k=x", PRESETS)))).toBe(
      "This chain card was made for a newer version of splinelink. Reload the page to update splinelink, then scan the card again.");
  });
});

it("a typed number out of range is named, with the range", () => {
  const typed = (pitch: string, half = "") => typedErrorText(refusal(() => typedChain("snap", pitch, half, PRESETS, 0)));
  expect(typed("60")).toBe("The pitch must be between 3.25 and 52 mm, because the design's pitch is 13 mm. Check the number, or measure the chain again.");
  expect(typed("13", "10")).toMatch(/^The pin diameter must be between 7\.902 and 9\.658 mm/);
  expect(typed("26", "8.78")).toMatch(/^The pin diameter must be between 15\.804 and 19\.316 mm, because the design's pin diameter is 17\.56 mm\./);
  expect(typed("abc")).toBe("The pitch (abc) isn't a number of millimeters, such as 12.987.");
});
