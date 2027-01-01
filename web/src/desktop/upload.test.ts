// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { isPhoto } from "./upload";

it("a dropped file is a photo by its type, or by a HEIC's name where the browser gives it no type", () => {
  for (const [name, type] of [["a.jpg", "image/jpeg"], ["a", "image/png"], ["IMG_1.HEIC", ""], ["b.heif", ""]] as const) expect(isPhoto({ name, type }), name).toBe(true);
  for (const [name, type] of [["notes.txt", "text/plain"], ["folder", ""], ["heic", ""], ["plan.pdf", "application/pdf"]] as const) expect(isPhoto({ name, type }), name).toBe(false);
});
