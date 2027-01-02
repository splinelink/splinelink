import { expect, it } from "vitest";
import { layerLines } from "./draw";

it("draws the layers' lines wide enough to see, each a whole number of 0.2 mm layers", () => {
  // Pixels to a mm: a phone's screen, a computer's, a computer's sharp one, and far more than any.
  for (const pixels of [4.7, 7.6, 15.2, 100]) {
    const layers = layerLines(pixels) / 0.2;
    expect(layers).toBeCloseTo(Math.round(layers), 9);
    expect(layerLines(pixels) * pixels * Math.cos(57 * Math.PI / 180)).toBeGreaterThanOrEqual(2.8 - 1e-4);
  }
  expect(layerLines(7.6)).toBeCloseTo(0.8, 9);
  expect(layerLines(15.2)).toBeCloseTo(0.4, 9);
  expect(layerLines(100)).toBeCloseTo(0.2, 9);
});
