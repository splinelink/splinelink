// A spline in the computer page's list before it opens, as one that came from a phone on an earlier visit: the page is the
// tool, not the opening. It is the unit tests' measurement (src/test-data/measurement.json).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import type { MeasurementDocument } from "../src/core/types";
import { curveFrom } from "../src/phone/curve";

const { document, chain } = JSON.parse(readFileSync(fileURLToPath(new URL("../src/test-data/measurement.json", import.meta.url)), "utf8")) as
  { document: MeasurementDocument; chain: { pitch_mm: number; half_width_mm: number; n_pins: number } };

export const storedSpline = () => curveFrom({ ...document, name: "IMG_0001.jpg" }, { chainName: "Snap-fit chain", ...chain })!;

export async function withSpline(page: Page): Promise<void> {
  await page.addInitScript((c) => {
    if (localStorage.getItem("splinelink-desktop:inbox") === null) localStorage.setItem("splinelink-desktop:inbox", JSON.stringify([c]));
  }, storedSpline());
}
