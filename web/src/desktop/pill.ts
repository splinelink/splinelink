// The link's status in the header, on the pages that hold the link to the phone (the home page, /buy/ and /print/), and
// what a press on it opens: the pairing code, or why there can't be one. In Fusion's palette it only says the status: its
// own box under the list has the code (side-view.ts renderPairing).

import { $ } from "../ui/dom";
import { html, nothing, render } from "../ui/html";
import { pairCode } from "./setup-view";
import { FUSION, lastPhone, page } from "./state";
import { statusLine, type StatusLine } from "./status";

let panel: HTMLElement | null = null;
/** A phone was on the link when the panel was opened: only one that comes after that closes it. */
let hadPhone = false;

const NO_RELAY: StatusLine = { lamp: "bad", text: "No relay", retry: false };

const lineNow = () => page.link ? statusLine(page.linkStatus, page.phoneHere, page.retryAt - Date.now()) : NO_RELAY;

export function renderStatus(): void {
  const line = lineNow();
  $("lamp").className = `lamp ${line.lamp}`;
  // Only when it changes: it is the page's status, read out by screen readers.
  if ($("link-text").textContent !== line.text) $("link-text").textContent = line.text;
  $("link-wait").textContent = line.countdown ?? "";
  $("link-state").title = page.phoneHere?.app ? `The phone runs ${page.phoneHere.app}` : "";
  $("retry").hidden = !line.retry;
  if (!panel?.matches(":popover-open")) return;
  if (page.phoneHere && !hadPhone) panel.hidePopover();
  else renderPanel(line);
}

function renderPanel(line: StatusLine): void {
  const phone = lastPhone(), name = (phone?.device ?? "").split(",")[0]!.trim() || "your phone";
  render(!page.link || line.lamp === "bad" ? html`<h2>${page.link ? line.text : "Pairing isn't available"}</h2>
      <p>${page.noPairing ?? "A phone can be paired once the connection is back."}</p>`
    : html`<h2>${phone ? "Pair another phone" : "Pair your phone"}</h2>${pairCode()}
      ${phone && !page.phoneHere ? html`<p class="quiet">To open the phone page on ${name} again, scan the same code.</p>` : nothing}`, panel!);
}

/** Wide enough for the words beside the code. */
const WIDTH = 400;

/** Under the pill, its right edge in line with it where there is room. */
function place(): void {
  const pill = $("link-state").getBoundingClientRect(), room = document.documentElement.clientWidth, wide = Math.min(WIDTH, room - 16);
  panel!.style.width = `${wide}px`;
  panel!.style.top = `${pill.bottom + scrollY + 10}px`;
  panel!.style.left = `${Math.max(8, Math.min(pill.right, room - 8) - wide)}px`;
}

export function wirePill(): void {
  if (FUSION) return;
  const pill = $<HTMLButtonElement>("link-state");
  pill.hidden = false;
  panel = document.createElement("div");
  panel.id = "pair-panel";
  panel.popover = "auto";                    // Esc and a click elsewhere close it
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Pair a phone");
  pill.after(panel);
  pill.popoverTargetElement = panel;
  panel.addEventListener("beforetoggle", (ev) => {
    const open = ev.newState === "open";
    pill.setAttribute("aria-expanded", String(open));
    if (!open) return;
    hadPhone = page.phoneHere !== null;
    renderPanel(lineNow());
    place();
  });
  addEventListener("resize", () => { if (panel!.matches(":popover-open")) place(); });
}
