import { describe, expect, it } from "vitest";
import { parseLink } from "../pipeline/chainlink";
import type { ChainSpec } from "../pipeline/types";
import type { Design } from "../print/calibrate";
import { measuredMail } from "./card-mail";

const design: Design = { base: "snap", pitch_mm: 13, half_width_mm: 4.39, rim_mm: 7.93 };
const chains = { snap: { pitch_mm: 13, half_width_mm: 4.39, n_pins: 13 } } as unknown as Record<string, ChainSpec>;
const measured = { pitch_mm: 12.94, half_width_mm: 4.445, scale: 1 } as Parameters<typeof measuredMail>[0];

describe("Email the card", () => {
  it("opens an email to nobody yet, with the card's link whole and the numbers to type", () => {
    const mail = new URL(measuredMail(measured, design, 20, { design, chains })!);
    expect([mail.protocol, mail.pathname]).toEqual(["mailto:", ""]);
    expect(mail.searchParams.get("subject")).toBe("splinelink chain card, 20 pins, pitch 12.94 mm");
    const lines = mail.searchParams.get("body")!.split("\r\n");
    expect(lines[1]).toMatch(/^https:\/\/splinelink\.com\/phone\/#cal=1;base=snap;p=12\.94;h=4\.445;n=20;k=.$/);
    expect(parseLink(lines[1]!, chains)).toMatchObject({ base: "snap", pitch_mm: 12.94, half_width_mm: 4.445, n_pins: 20 });
    expect(lines).toContain("Pitch: 12.94 mm");
    expect(lines).toContain("Pin diameter: 8.89 mm");
  });

  it("gives the design's pin diameter, at the chain's scale, where none was measured", () => {
    const mail = new URL(measuredMail({ pitch_mm: 26, scale: 2 } as typeof measured, design, 13, { design, chains })!);
    expect(mail.searchParams.get("body")).toContain("Pin diameter: 17.56 mm");
  });

  it("is left out for a chain that a card can't hold", () => {
    expect(measuredMail({ ...measured, pitch_mm: -1 }, design, 13, { design, chains })).toBeNull();
  });
});
