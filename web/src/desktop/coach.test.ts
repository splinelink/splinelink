import { expect, it } from "vitest";
import { nextStep, type CoachInput } from "./coach";

const ready: CoachInput = { phone: { device: "iPhone, Safari", here: true }, calibrated: true, ordered: false, camera: false };

it("says what to do next on the phone: open its page, scan the card, then the chain and the photo", () => {
  const away = { device: "iPhone, Safari", here: false };
  expect(nextStep({ ...ready, phone: away, calibrated: undefined })).toBe("On iPhone, open the splinelink page that appeared when you scanned the code.");
  expect(nextStep({ ...ready, phone: { device: "", here: false } })).toMatch(/^On the phone, open/);
  expect(nextStep({ ...ready, calibrated: null })).toMatch(/^Scan the code on the chain's card with the phone\./);
  for (const calibrated of [true, undefined] as const) expect(nextStep({ ...ready, calibrated })).toMatch(/^Wrap the chain around the object\./);
});

it("doesn't ask for the card of a chain that is still on its way, and a calibrated chain ends that", () => {
  for (const calibrated of [null, undefined]) expect(nextStep({ ...ready, calibrated, ordered: true })).toMatch(/^When your chain arrives/);
  expect(nextStep({ ...ready, ordered: true })).toMatch(/^Wrap the chain/);
});

it("follows the camera: the photo is next while it is open, whatever the chain", () => {
  for (const calibrated of [true, null, undefined] as const) expect(nextStep({ ...ready, calibrated, camera: true })).toMatch(/^Hold the phone over the chain at a slight angle\./);
});
