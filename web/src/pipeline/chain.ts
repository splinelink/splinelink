// splinelink/chain.py: the chain's physical description, checked as Python
// checks it (a ValueError there is a PipelineError here).

import { PipelineError } from "./errors";
import { floatRepr as f } from "./numeric";
import type { ChainSpec } from "./types";

const FIDUCIALS = ["dot", "ring"] as const;
const CONTACTS = ["edge", "round"] as const;
const SHADES = ["light", "dark"] as const;
export const GRAY_CHANNELS = ["luma", "r", "g", "b"] as const;

/** ChainSpec from chain.yaml's keys or saved settings (spec_from_dict). Older
 * files describe a ring as ring_outer_mm + ring_inner_mm, with no `fiducial`. */
export function specFromDict(raw: Record<string, unknown>): ChainSpec {
  const num = (k: string): number => {
    if (!(k in raw)) throw new PipelineError(`the chain is missing ${k}`);     // session.Options' message
    return Number(raw[k]);
  };
  let size: number, kind: string;
  if ("fiducial_mm" in raw || !("ring_outer_mm" in raw)) {
    size = num("fiducial_mm");
    kind = String(raw.fiducial ?? "dot");
  } else {
    size = num("ring_outer_mm");
    kind = String(raw.fiducial ?? "ring");
  }
  return makeSpec({
    pitch_mm: num("pitch_mm"),
    half_width_mm: num("half_width_mm"),
    fiducial_mm: size,
    n_pins: whole(num("n_pins"), "n_pins"),
    fiducial: kind as ChainSpec["fiducial"],
    ring_inner_mm: kind === "ring" ? Number(raw.ring_inner_mm || 0) : 0,
    max_bend_deg: Number(raw.max_bend_deg || 80),
    contact: String(raw.contact || "edge") as ChainSpec["contact"],
    fiducial_shade: String(raw.fiducial_shade || "light") as ChainSpec["fiducial_shade"],
    gray_channel: String(raw.gray_channel || "luma") as ChainSpec["gray_channel"],
  });
}

/** A pitch further than this from the design's is a chain printed at another scale; nearer, it is the print's own error. */
export const SCALED_PAST = 0.02;

/** How large a chain is against its design, from its pitch: 1 for one printed at the design's size (scale_of). */
export function scaleOf(pitch_mm: number, design_mm: number): number {
  const scale = pitch_mm / design_mm;
  return Math.abs(scale - 1) <= SCALED_PAST + 1e-9 ? 1 : scale;
}

/** The chain with the pitch it was measured to have, all of it as much larger or smaller than the design (at_pitch):
 * with the design's rims, detection loses a chain of about 1.5 times the pitch. */
export function atPitch<T extends Sizes>(spec: T, pitch_mm: number): T {
  const scale = scaleOf(pitch_mm, spec.pitch_mm);
  return { ...spec, pitch_mm, half_width_mm: spec.half_width_mm * scale, fiducial_mm: spec.fiducial_mm * scale,
    ...(spec.ring_inner_mm === undefined ? {} : { ring_inner_mm: spec.ring_inner_mm * scale }) };
}

/** A chain's lengths, all of which its scale changes; the pages' ChainSpec (core/types.ts) may leave the ring's hole out. */
type Sizes = Pick<ChainSpec, "pitch_mm" | "half_width_mm" | "fiducial_mm"> & { ring_inner_mm?: number };

/** int(value), or chain._whole's message: Infinity and NaN are no whole number. */
function whole(value: number, name: string): number {
  if (!Number.isFinite(value)) throw new PipelineError(`${name} must be a whole number`);
  return Math.trunc(value);
}

/** Python's str() of a float that is not finite. */
const pyNonFinite = (x: number) => (Number.isNaN(x) ? "nan" : x > 0 ? "inf" : "-inf");

/** A ChainSpec, checked as ChainSpec.__post_init__ checks it. */
export function makeSpec(s: ChainSpec): ChainSpec {
  for (const name of ["pitch_mm", "half_width_mm", "fiducial_mm", "ring_inner_mm", "max_bend_deg"] as const) {
    const v = s[name] ?? 0;
    if (!Number.isFinite(v)) throw new PipelineError(`${name} must be a finite number, got ${pyNonFinite(v)}`);
  }
  if (!Number.isFinite(s.n_pins)) throw new PipelineError("n_pins must be a whole number");
  if (!(s.pitch_mm > 0)) throw new PipelineError(`pitch_mm must be positive, got ${f(s.pitch_mm)}`);
  if (!(s.half_width_mm >= 0)) throw new PipelineError(`half_width_mm must be >= 0, got ${f(s.half_width_mm)}`);
  if (!FIDUCIALS.includes(s.fiducial)) throw new PipelineError(`fiducial must be one of ('dot', 'ring'), got '${s.fiducial}'`);
  if (!CONTACTS.includes(s.contact)) throw new PipelineError(`contact must be one of ('edge', 'round'), got '${s.contact}'`);
  if (!SHADES.includes(s.fiducial_shade)) {
    throw new PipelineError(`fiducial_shade must be one of ('light', 'dark'), got '${s.fiducial_shade}'`);
  }
  if (!GRAY_CHANNELS.includes(s.gray_channel)) {
    throw new PipelineError(`gray_channel must be one of ('luma', 'r', 'g', 'b'), got '${s.gray_channel}'`);
  }
  if (!(s.fiducial_mm > 0)) throw new PipelineError(`fiducial_mm must be positive, got ${f(s.fiducial_mm)}`);
  if (s.fiducial === "ring" && !(0 < s.ring_inner_mm && s.ring_inner_mm < s.fiducial_mm)) {
    throw new PipelineError(
      `need 0 < ring_inner_mm (${f(s.ring_inner_mm)}) < fiducial_mm (${f(s.fiducial_mm)}) for a ring`);
  }
  if (s.fiducial_mm >= s.pitch_mm) {
    throw new PipelineError(
      `fiducial_mm (${f(s.fiducial_mm)}) must be smaller than pitch_mm (${f(s.pitch_mm)}) or neighbouring fiducials touch`);
  }
  if (!(s.n_pins >= 3)) throw new PipelineError(`n_pins must be >= 3, got ${s.n_pins}`);
  if (!(s.max_bend_deg >= 30 && s.max_bend_deg <= 150)) {
    throw new PipelineError(`max_bend_deg must be between 30 and 150, got ${f(s.max_bend_deg)}`);
  }
  return { ...s };
}
