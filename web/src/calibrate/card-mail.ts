// "Email the card", at the end of the calibration wizard on a computer and on a phone: an email in the person's own mail
// program, addressed to nobody yet, with the chain card's link and its numbers. splinelink sends nothing and never sees
// the address. A mailto: link carries only text, so the email has the card's link, not its QR code: opening the link on
// the phone does what scanning the code does.

import { ChainLinkError, linkUrl, PHONE_PAGE } from "../pipeline/chainlink";
import type { Calibrated, Design } from "../print/calibrate";
import { measuredLink, type Presets } from "./design";

/** The numbers printed on a card and written in the email. */
export const cardNumbers = (r: Calibrated, design: Design): { pitch: string; pin: string } =>
  ({ pitch: r.pitch_mm.toFixed(2), pin: (2 * (r.half_width_mm ?? design.half_width_mm * r.scale)).toFixed(2) });

/** The mailto: address of the email for a card's link. */
export function cardMail(card: string, r: Calibrated, design: Design, pins: number): string {
  const { pitch, pin } = cardNumbers(r, design);
  const subject = `splinelink chain card, ${pins} pins, pitch ${pitch} mm`;
  const body = ["Open this link on your phone to load your chain's measurements:", card, "",
    `Pins: ${pins}`, `Pitch: ${pitch} mm`, `Pin diameter: ${pin} mm`, "",
    "You can also type the pitch and the pin diameter into Settings on the splinelink phone page."].join("\r\n");
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** The same for a chain just measured; null for one that a card can't hold. */
export function measuredMail(r: Calibrated, design: Design, pins: number, presets: Presets): string | null {
  try {
    return cardMail(linkUrl(measuredLink(r, pins), presets.chains, PHONE_PAGE), r, design, pins);
  } catch (e) {
    if (e instanceof ChainLinkError) return null;
    throw e;
  }
}
