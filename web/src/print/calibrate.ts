// The calibration calculator: a chain's pitch and pin diameter from calipers, and
// the chain-card link they make (docs/chain-link.md). The method is the one in
// docs/snap-chain.md (The owner's print, measured):
//
//   - Over N rims, the outside span (outer edge of the first rim to the outer
//     edge of the last) is N - 1 pitches plus one rim across; the inside span
//     (between the facing edges of the same two rims) is N - 1 pitches less one
//     rim. So pitch = (outside + inside) / (2 (N - 1)), and the rim's diameter,
//     (outside - inside) / 2, comes out as a check on where the jaws were.
//   - Outside span alone: pitch = (outside - rim) / (N - 1), with the design's
//     rim, so each 0.1 mm the printed rim is off moves the pitch 0.1 / (N - 1).
//   - A chain printed at another scale has rims of that scale too, so for one
//     more than 2% off the design, the outside span alone gives pitch =
//     design pitch x outside / (design pitch x (N - 1) + design rim).
//   - Pin diameter: the chain measured across at several pins, the mean. The link carries half of it (half_width_mm).
//
// Pure functions, for /print/ (src/print/main.ts) and later the phone page.
// Errors for people are returned, not thrown: the form shows them beside the
// field they name.

import { typedErrorText } from "../phone/card-error";
import { scaleOf } from "../pipeline/chain";
import { ChainLinkError, fmtMm, linkUrl, PHONE_PAGE, SCALES, type PresetNumbers } from "../pipeline/chainlink";

/** What the calculator needs of the chain's design: its preset's numbers. */
export interface Design {
  base: string;
  pitch_mm: number;
  half_width_mm: number;
  /** The rim's outside diameter (the preset's fiducial_mm). */
  rim_mm: number;
}

/** What the person typed, as typed. */
export interface CalipersText {
  rims: string;
  outside: string;
  inside: string;
  /** Widths across the chain at several pins (the pin diameter), separated by spaces, new lines or ";". */
  widths: string;
}

export type Field = keyof CalipersText;

export interface Calibrated {
  ok: true;
  /** Rounded to 0.01 mm, as a card shows and carries it. */
  pitch_mm: number;
  /** Before rounding. */
  pitch_raw_mm: number;
  method: "spans" | "outside";
  /** The rim's diameter worked out from the two spans (spans only). */
  rim_mm?: number;
  /** How large the chain is against the design: 1 for one printed at the design's size (pipeline/chain.ts scaleOf). */
  scale: number;
  /** What the person should know of a chain at another scale; in `notes` too. */
  scaleNote?: string;
  /** Half the pin diameter, which is rounded to 0.01 mm; absent when no widths were given (the preset's is used). */
  half_width_mm?: number;
  widths?: { n: number; mean_mm: number; spread_mm: number };
  /** Things worth a second look, in words; none stops the card. */
  notes: string[];
}

export interface Refused {
  ok: false;
  field: Field;
  error: string;
}

/** The rim may be this far from the design's before the jaws are suspected (starting guess:
 * the owner's print came out 0.08 mm under). */
export const RIM_TOLERANCE_MM = 0.5;
/** A pitch further than this from the design's is worth measuring again (starting guess:
 * the owner's print is 0.46% under). Past 2% it is taken for a chain printed at another scale. */
export const PITCH_NOTE = 0.01;
/** Widths that differ by more than this are worth measuring again. */
export const WIDTH_SPREAD_MM = 0.3;
export const MAX_RIMS = 200;

/** Rounded to 0.01 mm, half up. */
export const hundredths = (x: number): number => Math.floor(x * 100 + 0.5) / 100;

const fmt = (x: number, places = 2): string => x.toFixed(places);

/** A typed number of mm ("12.94", "12,94"), null when blank, NaN when not a number. */
export function readMm(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  return /^[0-9]+(\.[0-9]*)?$|^\.[0-9]+$/.test(t) ? Number(t) : NaN;
}

/** The widths, one number each; a word that isn't a number of mm is returned as `bad`. */
export function readWidths(text: string): { values: number[]; bad?: string } {
  const values: number[] = [];
  for (const word of text.split(/[\s;]+/).filter((w) => w !== "")) {
    const x = readMm(word);
    if (x === null || !Number.isFinite(x) || x <= 0) return { values, bad: word };
    values.push(x);
  }
  return { values };
}

/** The pitch that the spans over `gaps` pitches give, mm; `inside` null when only the outside span was measured. */
export function pitchFrom(outside: number, inside: number | null, gaps: number, design: Design): number {
  if (inside !== null) return (outside + inside) / (2 * gaps);
  const pitch = (outside - design.rim_mm) / gaps;
  return scaleOf(pitch, design.pitch_mm) === 1 ? pitch : design.pitch_mm * outside / (design.pitch_mm * gaps + design.rim_mm);
}

/** Whether a chain of this pitch can be measured (a card carries it): not for one half typed, or in inches. */
export const pitchInRange = (pitch: number, design: Design): boolean =>
  pitch >= design.pitch_mm * SCALES[0] && pitch <= design.pitch_mm * SCALES[1];

const percent = (x: number): string => `${Math.round(x * 100)}%`;

/** The chain's numbers from what was typed, or the first problem and the field it is in. */
export function calibrate(typed: CalipersText, design: Design): Calibrated | Refused {
  const refuse = (field: Field, error: string): Refused => ({ ok: false, field, error });

  const rimsText = typed.rims.trim();
  const rims = /^[0-9]+$/.test(rimsText) ? Number(rimsText) : NaN;
  if (!(Number.isInteger(rims) && rims >= 2 && rims <= MAX_RIMS)) {
    return refuse("rims", "Count the rims between the jaws. Enter a whole number, 2 or more. A span of 10 rims works well.");
  }
  const outside = readMm(typed.outside);
  if (outside === null) return refuse("outside", "Enter the outside span in millimeters, measured from the outer edge of the first rim to the outer edge of the last rim.");
  if (!Number.isFinite(outside) || outside <= 0) return refuse("outside", `The outside span (${typed.outside.trim()}) isn't a number of millimeters, such as 125.16.`);
  const inside = readMm(typed.inside);
  if (inside !== null && (!Number.isFinite(inside) || inside <= 0)) {
    return refuse("inside", `The inside span (${typed.inside.trim()}) isn't a number of millimeters, such as 107.74.`);
  }
  if (inside !== null && inside >= outside) {
    return refuse("inside", "The inside span must be shorter than the outside span, because it runs between the facing edges of the same two rims.");
  }

  const gaps = rims - 1, one = inside === null;
  const notes: string[] = [];
  const fromInches = (one ? outside * 25.4 - design.rim_mm : (outside + inside) * 25.4 / 2) / gaps;
  if (scaleOf(fromInches, design.pitch_mm) === 1) {
    return refuse("outside", `${one ? "This reading looks" : "These readings look"} like inches. Set the calipers to millimeters and measure again.`);
  }
  const pitchRaw = pitchFrom(outside, inside, gaps, design), scale = scaleOf(pitchRaw, design.pitch_mm);
  const rim = one ? undefined : (outside - inside) / 2;
  const gives = `${one ? "This reading gives" : "These readings give"} a pitch of ${fmtMm(pitchRaw)} mm`;
  let scaleNote: string | undefined;
  if (scale !== 1) {
    // Another scale, or the rims miscounted? A count that puts the pitch at the design's: any, when the rims measure
    // the design's size, which a scaled chain's don't; else one more or fewer, as a thing to check.
    const fits = (n: number): boolean => n >= 2 && scaleOf(pitchFrom(outside, inside, n - 1, design), design.pitch_mm) === 1;
    if (rim !== undefined && Math.abs(rim - design.rim_mm) < Math.abs(rim - design.rim_mm * scale)) {
      const n = Math.round(pitchRaw * gaps / design.pitch_mm) + 1;
      if (fits(n)) {
        return refuse("rims", `${gives}, but the rims measure ${fmt(rim)} mm across, which is the size of the design's rims. `
          + `Count the rims again, because ${n} rims would fit these readings.`);
      }
    }
    if (!pitchInRange(pitchRaw, design)) {
      return refuse("outside", `${gives}, which is ${percent(scale)} of the design pitch of ${fmtMm(design.pitch_mm)} mm. splinelink can measure with a chain `
        + `from ${percent(SCALES[0])} to ${percent(SCALES[1])} of the model's size. Check ${one ? "the reading" : "both readings"} and the number of rims.`);
    }
    const n = [rims - 1, rims + 1].find(fits);
    scaleNote = `This chain is ${percent(scale)} of the model's size. If you didn't scale the print, ${n === undefined
      ? `check ${one ? "the reading" : "both readings"} and the number of rims.` : `count the rims again, because ${n} rims would fit ${one ? "this reading" : "these readings"}.`}`;
    notes.push(scaleNote);
  }
  const rimMm = design.rim_mm * scale;
  if (rim === undefined) {
    notes.push(`Without the inside span, splinelink assumes that the rims are ${fmt(rimMm)} mm across, as designed. Each 0.1 mm of error `
      + `in a printed rim changes the pitch by ${fmt(0.1 / gaps, 3)} mm. Measure the inside span too to remove this error.`);
  } else if (Math.abs(rim - rimMm) > RIM_TOLERANCE_MM * Math.max(1, scale)) {
    notes.push(`The rims measure ${fmt(rim)} mm across, but the design's rims are ${fmt(rimMm)} mm${scale === 1 ? "" : " at this size"}. Make sure the large jaws were on `
      + "the outer edges of the two rims, and the small jaws on their facing edges.");
  }

  const off = pitchRaw / design.pitch_mm - 1;
  if (scale === 1 && Math.abs(off) > PITCH_NOTE) {
    notes.push(`The pitch is ${fmt(Math.abs(off) * 100, 1)}% ${off < 0 ? "under" : "over"} the design pitch of ${fmtMm(design.pitch_mm)} mm, `
      + "which is more than usual for a good print. Measure the chain again to make sure.");
  }

  const result: Calibrated = { ok: true, pitch_mm: hundredths(pitchRaw), pitch_raw_mm: pitchRaw, method: one ? "outside" : "spans", scale, notes };
  if (scaleNote !== undefined) result.scaleNote = scaleNote;
  if (rim !== undefined) result.rim_mm = rim;

  const widths = readWidths(typed.widths);
  if (widths.bad !== undefined) return refuse("widths", `"${widths.bad}" isn't a number of millimeters. Enter each pin diameter, such as 8.89, on its own line.`);
  if (widths.values.length > 0) {
    const n = widths.values.length;
    const mean = widths.values.reduce((a, b) => a + b, 0) / n;
    const spread = Math.max(...widths.values) - Math.min(...widths.values);
    const designPin = 2 * design.half_width_mm * scale;
    if (Math.abs(mean - designPin) > 0.1 * designPin) {
      return refuse("widths", `The average pin diameter is ${fmt(mean)} mm, which is more than 10% off the design's `
        + `${fmt(designPin)} mm${scale === 1 ? "" : " at this size"}. Measure across the chain at its widest point with the large jaws.`);
    }
    if (n > 1 && spread > WIDTH_SPREAD_MM) {
      notes.push(`The pin diameters differ by ${fmt(spread)} mm. Measure each pin again at its widest point, or leave the pin diameters out.`);
    }
    result.half_width_mm = hundredths(mean) / 2;
    result.widths = { n, mean_mm: mean, spread_mm: spread };
  }
  return result;
}

/** The chain-card link for a result (the address a card's QR code carries), or why there is none.
 * `colours`, when not the design's own (light rims read in gray), go in it too, so the card sets them. */
export function cardLink(c: Calibrated, design: Design, presets: PresetNumbers, page = PHONE_PAGE,
  colours: { shade: "light" | "dark"; channel: "luma" | "r" | "g" | "b" } = { shade: "light", channel: "luma" }): { url: string } | { error: string } {
  try {
    return {
      url: linkUrl({
        base: design.base, pitch_mm: c.pitch_mm, ...(c.half_width_mm !== undefined ? { half_width_mm: c.half_width_mm } : {}),
        ...(colours.shade !== "light" || colours.channel !== "luma" ? { fiducial_shade: colours.shade, gray_channel: colours.channel } : {}),
      }, presets, page),
    };
  } catch (e) {
    if (e instanceof ChainLinkError) return { error: typedErrorText(e) };
    throw e;
  }
}
