// What to do next on the phone, in one line under the opening words: from when a phone has paired until the first spline
// (setup-view.ts). It follows what the phone tells the computer: its hello (its page is open), its chain message (a
// card's link or a typed pitch, else the design's numbers) and its activity message (the camera open). Not in the Fusion palette.
//
// Pure: the page passes in what it knows.

export interface CoachInput {
  /** The paired phone's name ("" if it hasn't said) and whether its page is open now. */
  phone: { device: string; here: boolean };
  /** The phone's chain is calibrated; null for the design's numbers, undefined while it hasn't said. */
  calibrated: true | null | undefined;
  /** The person has ordered a chain, and no calibrated one is known yet (setup.ts). */
  ordered: boolean;
  /** The camera view is open on the phone now. */
  camera: boolean;
}

export function nextStep(i: CoachInput): string {
  // The chain is advice, not a gate: with the camera open, the photo is what to do.
  if (i.camera) return "Hold the phone over the chain at a slight angle. The phone takes the photo automatically.";
  if (!i.phone.here) return `On ${i.phone.device.split(",")[0]!.trim() || "the phone"}, open the splinelink page that appeared when you scanned the code.`;
  if (!i.calibrated && i.ordered) return "When your chain arrives, scan the code on its card with the phone.";
  if (i.calibrated === null) return "Scan the code on the chain's card with the phone. Until then, splinelink uses the design pitch.";
  return "Wrap the chain around the object. Lift the chain off, lay it flat, and tap Scan on the phone.";
}
