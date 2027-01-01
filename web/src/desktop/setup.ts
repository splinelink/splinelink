// The settings under the tool (for UI review/FLOW.md; D38): what the strip along the bottom of the tool says of the
// chain, the phone and the CAD programs, and which setup step each of its three columns still has at its top. A step
// is there while it is to do; once done it goes, and the strip and the column's rows have its result.
//
// Pure: the page passes in what it knows (setup-view.ts draws it).

import { fmtMm } from "../pipeline/chainlink";
import { programName, type ProgramKey } from "./cad";

export type ColumnKey = "chain" | "phone" | "cad";

/** The chain in use, as far as this computer knows. */
export interface ChainNow {
  pitch_mm: number;
  half_width_mm: number;
  /** "150% of the model's size", for a chain printed at another scale. */
  size?: string | null;
  /** The phone's own; measured on this computer with the calibration wizard and not yet on a phone; with no phone
   * paired, kept here from a card opened on this computer or from an earlier phone; or the design's numbers, for a
   * phone with no calibrated chain. */
  from: "phone" | "wizard" | "card" | "earlier" | "design";
}

/** What the paired phone said of its lens: its 35 mm focal length (null from an older phone page, which only says
 * that it knows one), or that it knows none. */
export type Lens = { known: true; focal35: number | null } | { known: false };

export interface SetupInput {
  /** null while no chain is known. */
  chain: ChainNow | null;
  /** The paired phone (its name, "" if it hasn't said); null before any has paired. */
  phone: { device: string } | null;
  /** undefined while the phone hasn't said. */
  lens: Lens | undefined;
  /** The CAD programs picked (cad.ts). */
  cad: readonly ProgramKey[];
  /** The person says that a chain is on its way; nothing once there is a calibrated one. */
  ordered: boolean;
  /** Photos are measured on this computer (D9), so no phone is needed. */
  desktopOnly: boolean;
}

/** One cell of the strip. Half done: something is set, and a step is left. */
export interface Cell {
  key: ColumnKey;
  label: string;
  state: "done" | "half" | "todo";
  text: string;
  /** What a phone's width has room for. */
  short: string;
  /** Nothing to do about it for now: the other columns come first. */
  waits?: true;
}

export function cells(i: SetupInput): Cell[] {
  return [chainCell(i), phoneCell(i), cadCell(i)];
}

function chainCell(i: SetupInput): Cell {
  const cell = { key: "chain", label: "Chain" } as const;
  if (chainStep(i) === "ordered") return { ...cell, state: "half", text: "On its way", short: "On its way", waits: true };
  if (!i.chain) return { ...cell, state: "todo", text: "Not set", short: "Not set" };
  const pitch = `${fmtMm(i.chain.pitch_mm)} mm`;
  if (i.chain.from === "design") return { ...cell, state: "half", text: `${pitch} · not calibrated`, short: "Uncalibrated" };
  if (chainStep(i) === "send") return { ...cell, state: "half", text: `${pitch} · not on the phone`, short: "Not on phone" };
  return { ...cell, state: "done", text: pitch, short: pitch };
}

function phoneCell({ phone, lens, desktopOnly }: SetupInput): Cell {
  const cell = { key: "phone", label: "Phone" } as const;
  if (!phone && desktopOnly) return { ...cell, state: "done", text: "Desktop only", short: "Desktop only" };
  if (!phone) return { ...cell, state: "todo", text: "Not paired", short: "Not paired" };
  const name = phone.device.split(",")[0]!.trim() || "Paired";       // "iPhone, Safari": the column has the browser
  if (!lens) return { ...cell, state: "half", text: name, short: name };
  if (!lens.known) return { ...cell, state: "half", text: `${name} · lens not set`, short: "Lens not set" };
  return { ...cell, state: "done", text: `${name} · ${lens.focal35 === null ? "lens set" : `${lensText(lens.focal35)} lens`}`, short: name };
}

function cadCell({ cad }: SetupInput): Cell {
  const cell = { key: "cad", label: "CAD" } as const;
  if (!cad.length) return { ...cell, state: "todo", text: "Not picked", short: "Not picked" };
  const first = programName(cad[0]!);
  return { ...cell, state: "done", text: cad.map(programName).join(", "), short: cad.length > 1 ? `${first} +${cad.length - 1}` : first };
}

/** A lens's focal length as the page says it, "26 mm". */
export const lensText = (focal35: number) => `${+focal35.toFixed(1)} mm`;

/** The step at the top of the Chain column: get one, wait for the one ordered (a phone paired meanwhile has the
 * design's numbers), calibrate the one the phone has, or send it the one measured here. */
export function chainStep({ chain, phone, ordered }: SetupInput): "get" | "ordered" | "calibrate" | "send" | null {
  if (ordered && (!chain || chain.from === "design")) return "ordered";
  if (!chain) return "get";
  if (chain.from === "design") return "calibrate";
  // With no phone paired the pairing code brings it along.
  return chain.from === "wizard" && phone ? "send" : null;
}

export function phoneStep({ phone, lens, desktopOnly }: SetupInput): "pair" | "lens" | null {
  if (!phone) return desktopOnly ? null : "pair";
  return lens?.known === false ? "lens" : null;
}

/** The column open in a narrow window until the person opens another: the first with something left to do, a chain
 * on its way last. */
export function firstToDo(all: readonly Cell[]): ColumnKey | null {
  const left = all.filter((c) => c.state !== "done");
  return (left.find((c) => !c.waits) ?? left[0])?.key ?? null;
}

/** The opening words and the demo, in the tool's place: until there is a phone, a curve or a photo to show. */
export function showsHello(i: { paired: boolean; curves: number; draft: boolean }): boolean {
  return !i.paired && i.curves === 0 && !i.draft;
}
