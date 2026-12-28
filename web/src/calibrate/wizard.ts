// The calibration wizard (D37, three steps since D39; for UI review/FLOW.md, First-run setup): what the calipers read
// (src/print/calibrate.ts), one reading a step, camera-free. On a computer it is on /print/, on a phone
// /phone/calibrate/; both draw the same steps (view.ts) and differ only in what the result does (computer.ts, phone.ts).
//
// Pure: the steps, moving between them, the pitch as it is typed, and the result.

import { calibrate, MAX_RIMS, pitchFrom, pitchInRange, readMm, readWidths, type Calibrated, type CalipersText, type Design, type Field } from "../print/calibrate";
import { scaleOf } from "../pipeline/chain";

/** A step's own field. The number of rims between the jaws is set on the first step, beside its reading. */
export type Reading = Exclude<Field, "rims">;

export interface Step {
  field: Reading;
  /** Its name in the bar over the steps. */
  tab: string;
  label: string;
  hint: string;
  /** Skip clears the field and goes on. */
  skippable: boolean;
  multiline?: boolean;
}

export const STEPS: readonly Step[] = [
  { field: "outside", tab: "Outside", label: "Outside span", hint: "Use the large jaws to measure across the outer edges of the first and last rims.", skippable: false },
  { field: "inside", tab: "Inside", label: "Inside span", hint: "Use the small jaws to measure the space between the same two rims.", skippable: true },
  { field: "widths", tab: "Width", label: "Width at the joints", hint: "Measure across the chain at its widest point, at a few different joints. Enter one measurement per line.",
    skippable: true, multiline: true },
];

/** The rims between the jaws to start with: 9 pitches, 126 mm, in reach of 150 mm calipers. */
const RIMS = "10";

export interface WizardState {
  /** The pins in the chain, as the page has it (view.ts WizardPage): no more rims than these can be between the jaws. */
  pins: number;
  /** 0 to 2: the step on show; 3: the result. */
  step: number;
  typed: CalipersText;
  /** The problem with what was typed, on the step it is about. */
  error: string | null;
  result: Calibrated | null;
}

export function startWizard(pins: number): WizardState {
  return { pins, step: 0, typed: { rims: RIMS, outside: "", inside: "", widths: "" }, error: null, result: null };
}

/** The step a field is on: the rims are counted on the first. */
export const stepOf = (field: Field): number => Math.max(0, STEPS.findIndex((s) => s.field === field));

/** What was typed up to and including the step on show, the later fields blank: what can be judged so far. */
function typedSoFar(w: WizardState): CalipersText {
  const out = { ...w.typed, rims: String(rimsOf(w)) };
  for (const s of STEPS.slice(w.step + 1)) out[s.field] = "";
  return out;
}

/** The field on show changed. */
export function typeIn(w: WizardState, text: string): WizardState {
  const field = STEPS[w.step]?.field;
  return field ? { ...w, typed: { ...w.typed, [field]: text }, error: null } : w;
}

/** The most rims that can be between the jaws: one on every pin. */
const mostRims = (w: WizardState): number => Math.min(MAX_RIMS, w.pins);

/** The rims between the jaws: as counted, or every one of a chain that has fewer. */
export const rimsOf = (w: WizardState): number => Math.min(mostRims(w), Number(w.typed.rims));

/** One rim more or fewer between the jaws. */
export function countRims(w: WizardState, by: 1 | -1): WizardState {
  return { ...w, typed: { ...w.typed, rims: String(Math.max(2, Math.min(mostRims(w), rimsOf(w) + by))) }, error: null };
}

/** The pitch what is typed so far gives, in mm, or null while it gives none (blank, or too far from any chain's: half typed). */
export function pitchSoFar(w: WizardState, design: Design): number | null {
  const typed = typedSoFar(w), gaps = rimsOf(w) - 1;
  const outside = readMm(typed.outside), inside = readMm(typed.inside);
  if (!outside) return null;
  const pitch = pitchFrom(outside, inside || null, gaps, design);
  return pitchInRange(pitch, design) ? pitch : null;
}

/** What to say of a chain at another scale, from what is typed so far; null for one at the design's. */
export function scaleSoFar(w: WizardState, design: Design): string | null {
  const r = calibrate({ ...typedSoFar(w), widths: "" }, design);
  return r.ok ? r.scaleNote ?? null : null;
}

/** The half width the widths typed so far give, else the design's. */
export function halfSoFar(w: WizardState, design: Design): number {
  const { values } = readWidths(w.typed.widths);
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length / 2 : design.half_width_mm * scaleOf(pitchSoFar(w, design) ?? design.pitch_mm, design.pitch_mm);
}

/** Next: on, if what is typed so far holds; else the problem, on the step it is about (an earlier one is gone back
 * to). A step left blank is no problem until the end, so that the steps can be looked through before anything is
 * measured. After the last step, the result. */
export function next(w: WizardState, design: Design): WizardState {
  const s = STEPS[w.step];
  if (!s) return w;
  const last = w.step === STEPS.length - 1;
  if (!last && w.typed[s.field].trim() === "") return goTo(w, w.step + 1);
  const r = calibrate(typedSoFar(w), design);
  if (!r.ok) {
    const blank = r.field !== "rims" && w.typed[r.field].trim() === "";
    return blank && !last ? goTo(w, w.step + 1) : { ...w, step: Math.min(w.step, stepOf(r.field)), error: r.error, result: null };
  }
  return last ? { ...w, step: STEPS.length, error: null, result: r } : goTo(w, w.step + 1);
}

/** Any step, from any other or from the result, whatever is typed. */
export const goTo = (w: WizardState, step: number): WizardState => ({ ...w, step, error: null, result: null });

/** Skip: the field cleared, then on as Next. */
export function skip(w: WizardState, design: Design): WizardState {
  const s = STEPS[w.step];
  if (!s?.skippable) return w;
  return next({ ...w, typed: { ...w.typed, [s.field]: "" } }, design);
}

/** Back a step; from the result, to the last step. */
export function back(w: WizardState): WizardState {
  return w.step === 0 ? w : goTo(w, w.step - 1);
}
