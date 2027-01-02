// What a person reads when a chain card's link, or a chain's typed numbers, are refused. pipeline/chainlink.ts is a
// port of splinelink/chainlink.py and keeps its messages word for word (one set of test vectors for both), so the
// words for a person are here, by the error's code.

import { fmtMm, type ChainLinkError, type ChainLinkErrorCode } from "../pipeline/chainlink";

/** A card made by a newer splinelink: this page is the old one, so reading the card again would not help. */
const NEWER: readonly ChainLinkErrorCode[] = ["version", "unknown_preset"];

/** A chain card's link that can't be used. `debug`: with the technical reason after it. */
export function cardErrorText(e: ChainLinkError, debug = false): string {
  const text = NEWER.includes(e.code)
    ? "This chain card was made for a newer version of splinelink. Reload the page to update splinelink, then scan the card again."
    : e.code === "unknown_field"            // either way: before launch a card's pin diameter was given as half of it (h=)
      ? "This chain card was made for another version of splinelink. Reload the page, then scan the card again. "
        + "If the card still can't be read, make a new card or calibrate the chain again."
      : "splinelink couldn't read this chain card. Scan the card again, or enter the pitch in Settings.";
  return debug ? `${text} (${e.message})` : text;
}

/** Numbers typed or measured that no card may carry: which one is out, and what it may be. */
export function typedErrorText(e: ChainLinkError): string {
  if (!e.range) return e.message;
  const { lo, hi, design } = e.range, what = e.code === "pitch" ? "pitch" : "pin diameter";
  return `The ${what} must be between ${fmtMm(lo)} and ${fmtMm(hi)} mm, because the design's ${what} is ${fmtMm(design)} mm. `
    + "Check the number, or measure the chain again.";
}
