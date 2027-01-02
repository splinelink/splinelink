// The rest of the page round the tool (setup.ts; D38): the opening words and the demo in the tool's place on a first
// visit, the strip along the tool's bottom edge, and under it the settings in three columns, Chain, Phone and CAD.
// Each setting is here and nowhere else on the site's computer pages. The strip sticks to the top as the columns'
// heading once the page is scrolled to them. In a narrow window the columns are three headings, one open at a time.
// None of it in Fusion's palette.

import { fmtMm } from "../pipeline/chainlink";
import { openingView, runOpening } from "../opening/opening";
import { $, reducedMotion } from "../ui/dom";
import { html, live, nothing, render, unsafeSVG, type TemplateResult } from "../ui/html";
import { hasAddon, type ProgramKey } from "./cad";
import { cadChips, cadPick, onPicked } from "./cad-pick";
import { copyLink } from "./clipboard";
import { nextStep } from "./coach";
import { closeDock, dockOpen, floating, openDock, wireDock } from "./dock";
import { fold, openFold } from "./fold";
import { programHelp } from "./help";
import { unpair } from "./link";
import { chainFields, focalRow } from "./measure-settings";
import { qrSvg } from "./qr";
import { leaveOpening } from "./reveal";
import { cells, chainStep, firstToDo, lensText, phoneStep, showsHello, type Cell, type ColumnKey, type SetupInput } from "./setup";
import { DESKTOP_ONLY_KEY, FUSION, HOME, ORDERED_KEY, chainNow, chainOrdered, desktopOnly, lastPhone, page, pairUrl, phoneChain, phoneLens, refresh, relayUrl, site, store } from "./state";
import { uploadView } from "./upload";

/** As setup.css has it: below this width the columns are headings that open. */
const narrow = () => matchMedia("(max-width: 820px)").matches;

function input(): SetupInput {
  const phone = lastPhone(), chain = chainNow();
  return { chain, phone: phone && { device: page.phoneHere?.device || phone.device }, lens: phone ? phoneLens() : undefined, cad: cadPick(),
    ordered: chainOrdered(chain), desktopOnly: desktopOnly() };
}

export function renderSetup(): void {
  if (FUSION) return;
  const i = input(), all = cells(i);
  let hello = HOME && !page.trying && showsHello({ curves: page.inbox.curves.length, draft: page.draft !== null });
  // The first spline while the tab is out of sight: the page changes when the person is back to see it (wireSetup).
  if (opening && !hello && !page.trying && document.hidden) hello = true;
  const play = opening && !hello && !page.trying ? leaveOpening() : null;
  opening = hello;
  document.body.classList.toggle("first-visit", hello);
  document.body.classList.toggle("trying", page.trying);
  if (HOME) render(!hello ? nothing : i.desktopOnly ? uploadView() : html`${openingView()}${i.phone ? nextLine(i) : html`<p class="try-it"><a class="btn"
    href="#try">Try it with a virtual chain</a><span>Scan a chain on this screen with your phone.</span></p>`}`, $("hello"));
  if (HOME) runOpening(hello ? $("hello") : null);
  render(html`${all.map(cellView)}<button type="button" class="updown" data-act="updown" @click=${upDown}></button>`, $("strip"));
  flashChanged(all);
  const shown = openColumn === undefined ? firstToDo(all) : openColumn;
  const bodies: Record<ColumnKey, () => TemplateResult> = { chain: () => chainColumn(i), phone: () => phoneColumn(i), cad: () => cadColumn(i) };
  render(all.map((c) => html`<section class=${c.key === shown ? "col open" : "col"} data-col=${c.key} aria-label=${c.label} tabindex="-1">
    <button type="button" class="colh ${c.state}" aria-expanded=${String(c.key === shown)} @click=${() => {
      openColumn = c.key === shown ? null : c.key;
      refresh();
    }}>${mark(c)}<span>${c.label}</span></button>
    <div class="colb">${bodies[c.key]()}</div></section>`), $("columns"));
  sayWhichWay();
  play?.();
}

/** The opening was on show when the page was last drawn. */
let opening = false;

/** With a phone paired, under the opening words: what to do next on it (coach.ts). */
function nextLine(i: SetupInput): TemplateResult {
  const known = phoneChain();
  const next = nextStep({ phone: { device: i.phone!.device, here: page.phoneHere !== null }, calibrated: known ? true : known,
    ordered: i.ordered, camera: page.phoneCamera });
  return html`<p class="next"><b>Next</b><span role="status">${next}</span>${known ? nothing
    : html`<span class="or">If you don't have a chain yet, <a href="#try">try it with a virtual chain</a>.</span>`}</p>`;
}

// ---- the strip ----------------------------------------------------------------------------------------------------

const mark = (c: Cell) => html`<span class="mk" aria-hidden="true">${{ done: "✓", half: "!", todo: "" }[c.state]}</span>`;

function cellView(c: Cell): TemplateResult {
  return html`<button type="button" class="cellb ${c.state}" data-cell=${c.key} aria-label=${`${c.label}: ${c.text}`} @click=${() => showColumn(c.key)}>
    ${mark(c)}<span class="t"><span class="lg">${c.label}</span><span class="v"><span class="wide">${c.text}</span><span class="short">${c.short}</span></span></span></button>`;
}

let said: Record<string, string> | null = null;

/** A cell whose words have just changed (a phone paired, its lens learned) lights up once. */
function flashChanged(all: readonly Cell[]): void {
  if (!Object.keys(page.chains).length) return;                // the presets come a moment after the page: not news
  const before = said;
  said = Object.fromEntries(all.map((c) => [c.key, c.text]));
  if (!before) return;
  for (const c of all) if (before[c.key] !== c.text && c.state !== "todo") light(`[data-cell="${c.key}"]`, "--link", 1600);
}

/** A colour that fades away, where the eye should go. */
function light(where: string, colour: string, ms: number): void {
  if (reducedMotion()) return;
  document.querySelector(where)?.animate([{ backgroundColor: `color-mix(in srgb, var(${colour}) 32%, transparent)` }, { backgroundColor: "transparent" }],
    { duration: ms, easing: "ease-out" });
}

// ---- getting there and back ---------------------------------------------------------------------------------------

/** The column open in a narrow window: undefined until the person opens or closes one (setup.ts firstToDo), null for none. */
let openColumn: ColumnKey | null | undefined;

const go = (top: number) => scrollTo({ top, behavior: reducedMotion() ? "auto" : "smooth" });
const topUnderStrip = (el: Element) => Math.max(0, el.getBoundingClientRect().top + scrollY - $("strip").offsetHeight);
const settingsTop = () => topUnderStrip($("columns"));
/** The page may end before the strip has come to the window's top. */
const atSettings = () => scrollY > 40 && scrollY > Math.min(settingsTop(), document.documentElement.scrollHeight - innerHeight) - 80;

/** Back up to the curve or photo on show. */
export function scrollToTool(): void {
  if (!FUSION && scrollY > 0) go(0);
}

/** The column the settings over the page were opened at, or last turned to. */
let dockAt: ColumnKey | null = null;

function showColumn(key: ColumnKey): void {
  if (dockOpen() && dockAt === key) {
    closeDock();
    return;
  }
  const over = !HOME && (dockOpen() || floating());
  openColumn = key;
  refresh();
  if (over) {
    dockAt = key;
    openDock();
    sayWhichWay();
  }
  const col = document.querySelector<HTMLElement>(`[data-col="${key}"]`)!;
  col.focus({ preventScroll: true });
  if (!over) go(narrow() ? topUnderStrip(col) : settingsTop());
  else if (narrow()) $("columns").scrollTop = col.offsetTop;
  light(`[data-col="${key}"]`, "--curve", 900);         // which of the three, or that it is here already
}

function upDown(): void {
  if (dockOpen()) closeDock();
  else if (HOME || !floating()) go(atSettings() ? 0 : settingsTop());
  else showColumn(firstToDo(cells(input())) ?? "chain");
}

/** The strip's last key: down to the settings, or back up to the curves; not there while the window shows it all. */
function sayWhichWay(): void {
  const key = document.querySelector<HTMLElement>("#strip .updown");
  const up = atSettings();
  if (!key) return;
  key.hidden = HOME && !up && document.documentElement.scrollHeight - innerHeight < 40;
  const way = dockOpen() ? "close" : up ? "up" : HOME || !floating() ? "down" : "open";
  if (key.dataset.way === way) return;
  key.dataset.way = way;
  const [word, arrow, label] = {
    close: ["Close", "↓", "Close the settings"],
    open: ["Settings", "↑", "Open the settings"],
    down: ["Settings", "↓", "Down to the settings"],
    up: HOME ? ["Splines", "↑", "Up to the splines"] : ["Top", "↑", "Up to the top of the page"],
  }[way] as [string, string, string];
  key.innerHTML = `<span>${word}</span> ${arrow}`;
  key.setAttribute("aria-label", label);
}

export function wireSetup(): void {
  if (FUSION) return;
  addEventListener("scroll", sayWhichWay, { passive: true });
  addEventListener("resize", sayWhichWay);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && opening) refresh(); });
  if (!HOME) wireDock(sayWhichWay);
  // Splines, in the header: they are here, above the settings. Loading the page again would lose a photo not yet added.
  else document.querySelector(".top nav [aria-current]")!.addEventListener("click", (ev) => {
    ev.preventDefault();
    scrollToTool();
  });
}

/** A program just picked, here or in the Into CAD panel (cad-pick.ts): its steps open. One with an add-on to install
 * has them brought into view, wherever it was picked. */
onPicked((key: ProgramKey) => {
  openFold(`cad-${key}`);
  openColumn = "cad";
  refresh();
  if (hasAddon(key)) document.querySelector(`[data-fold="cad-${key}"]`)?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "nearest" });
});

// ---- the columns --------------------------------------------------------------------------------------------------

const step = (key: string, n: number, title: string, body: TemplateResult) =>
  html`<div class="step" data-step=${key}><h3><i>${n}</i>${title}</h3>${body}</div>`;

const rows = (all: readonly (readonly [string, string])[]) =>
  html`<table class="rows"><tbody>${all.map(([k, v]) => html`<tr data-row=${k}><th scope="row">${k}</th><td>${v}</td></tr>`)}</tbody></table>`;

/** The pairing code, and its link for a phone that can't scan it: copied, or shown to copy by hand where copying fails. */
export function pairCode(): TemplateResult {
  const url = pairUrl();
  return html`<div class="qr-row">${unsafeSVG(qrSvg(url, "QR code: the phone page, paired with this computer"))}
    <div><p>Scan this code with your phone's camera app, or with the <b>Scan</b> button on the phone page.</p>
      <div class="url" data-pair-link ?hidden=${!page.linkShown}>${url}</div>
      <button type="button" class="btn small" data-act="copy-link" @click=${() => void copyLink()}>Copy link instead</button></div></div>`;
}

const SET_BY = { phone: "the phone", wizard: "calibration on this computer", card: "the chain's card", earlier: "an earlier phone" } as const;

function chainColumn(i: SetupInput): TemplateResult {
  const { chain, phone } = i, to = chainStep(i);
  // Also with a phone paired, whose chain has the design's numbers until there is a card to scan.
  const ordered = html`<button type="button" class="btn small" data-act="ordered" @click=${() => setOrdered(true)}>I've ordered one</button>`;
  /** With no phone to scan the card, the chain is set on this computer. */
  const here = i.desktopOnly && !phone;
  const calibrate = html`<a href=${site("print/#calibrate")}>calibrate the chain</a> with calipers, or pair your phone and scan the code on the chain's card`;
  const meanwhile = [phoneStep(i) ? "set up your phone" : "", i.cad.length ? "" : "pick your CAD program"].filter(Boolean).join(" and ");
  return html`
    ${to === "get" ? step("get", 1, "Get a chain", html`
      <div class="acts"><a class="btn" href=${site("buy/")}>Buy a chain</a><a class="btn" href=${site("print/")}>Print your own</a>${ordered}</div>
      ${here ? html`<p>If you already have one, ${calibrate}.</p>` : html`<p>If you already have a chain, scan the code on its card with your phone. This step is ${phone ? "then marked done" : "marked done once the phone is paired"}.</p>
      <p class="quiet">If you printed your own chain, <a href=${site("print/#calibrate")}>calibrate it</a> before you use it.</p>`}`) : nothing}
    ${to === "ordered" ? step("ordered", 1, "Your chain is on its way", html`
      <p>When the chain arrives, ${here ? calibrate : "scan the code on its card with your phone"}.${meanwhile ? ` Until then, you can ${meanwhile}.` : ""}</p>
      <button type="button" class="btn small" data-act="not-ordered" @click=${() => setOrdered(false)}>I haven't ordered one</button>`) : nothing}
    ${to === "calibrate" ? step("calibrate", 1, "Calibrate your chain", html`
      <p>The phone is using the design pitch of ${fmtMm(chain!.pitch_mm)} mm. Scan the code on the chain's card with the phone, or calibrate the chain with calipers.</p>
      <div class="acts"><a class="btn" href=${site("print/#calibrate")}>Calibrate the chain</a></div>
      <p class="quiet">If you don't have a chain yet, <a href=${site("buy/")}>buy one</a> or <a href=${site("print/")}>print your own</a>.</p>${ordered}`) : nothing}
    ${to === "send" ? step("send", 1, "Send the calibration to your phone", pairCode()) : nothing}
    ${chain && chain.from !== "design" ? html`${rows([["Pitch", `${fmtMm(chain.pitch_mm)} mm`], ["Pin diameter", `${fmtMm(2 * chain.half_width_mm)} mm`],
        ...(chain.size ? [["Size", chain.size] as [string, string]] : []), ["Set by", SET_BY[chain.from]]])}
      <div class="acts more"><a class="btn small" href=${site("print/#calibrate")}>Calibrate again</a><a class="btn small plain" href=${site("buy/")}>Buy another</a><a
        class="btn small plain" href=${site("print/")}>Print another</a></div>` : nothing}
    ${i.desktopOnly ? fold("chain-more", "Advanced", chainFields(), true) : nothing}`;
}

/** The key pressed goes with its step: the focus goes to the key in its place, or in a narrow window, which may have gone
 * on to the Phone column, to the column now open. */
function setOrdered(on: boolean): void {
  if (on) store.set(ORDERED_KEY, "1");
  else store.remove(ORDERED_KEY);
  refresh();
  document.querySelector<HTMLElement>(narrow() ? ".col.open" : `[data-act="${on ? "not-ordered" : "ordered"}"]`)?.focus();
}

function setDesktopOnly(on: boolean): void {
  if (on) store.set(DESKTOP_ONLY_KEY, "1");
  else store.remove(DESKTOP_ONLY_KEY);
  refresh();
}

function phoneColumn(i: SetupInput): TemplateResult {
  const { phone, lens } = i, to = phoneStep(i);
  const pair = (title: string) => fold("phone-pair", title, html`<div class="code">${pairCode()}</div>`);
  const its = !lens ? "not known until the phone's page is open" : !lens.known ? "not set" : lens.focal35 === null ? "set" : `${lensText(lens.focal35)} (35 mm equiv.)`;
  return html`
    ${to === "pair" ? step("pair", 2, "Pair your phone", pairCode()) : nothing}
    ${to === "lens" ? step("lens", 2, "Set your phone's lens", html`
      <p>Take any photo with your phone's camera app. Then ${page.inbox.curves.length ? html`tap <b>Choose photo</b> in the splinelink page's <b>Settings</b>`
        : html`tap <b>Choose photo</b> on the splinelink page`} and select that photo. The phone keeps the lens until its browser's data is cleared.</p>`) : nothing}
    ${phone ? html`${rows([["Phone", phone.device || "paired"], ["Phone's page", page.phoneHere ? "open now" : "closed"], ["Lens", its]])}
      ${pair("Pair another phone")}
      ${fold("phone-unpair", "Unpair", html`<p>Every phone paired with this computer will have to scan a new code. Splines already on this computer are kept.</p>
        <button type="button" class="btn small" data-act="unpair" @click=${() => void unpair()}>Unpair…</button>`)}` : to ? nothing : pair("Pair a phone")}
    ${fold("phone-more", "Advanced", html`${desktopOnlyField(i)}<table class="rows"><tbody>${i.desktopOnly ? focalRow() : nothing}
        <tr data-row="Relay"><th scope="row">Relay</th><td>${relayUrl ? new URL(relayUrl).host : "none"}</td></tr></tbody></table>
      <p class="quiet">The camera, the live view and the stored photos have their settings on the phone's own page.</p>`, true)}`;
}

function desktopOnlyField(i: SetupInput): TemplateResult {
  return html`<label class="tick"><input type="checkbox" data-act="desktop-only" .checked=${live(i.desktopOnly)}
      @change=${(ev: Event) => setDesktopOnly((ev.target as HTMLInputElement).checked)}>Desktop-only mode</label>
    <p class="quiet">This mode lets you measure photos on this computer without pairing a phone. Measuring
      with the phone is the better way, because the phone's page guides the photo and sends the spline here by itself.</p>`;
}

function cadColumn({ cad }: SetupInput): TemplateResult {
  // The chips stay the same elements as the step goes, so a chip pressed keeps the focus.
  return html`
    <div class=${cad.length ? "picked" : "step"} data-step="cad">${cad.length ? nothing
      : html`<h3><i>3</i>Pick your CAD</h3><p>Your choice sets which export buttons appear beside each spline.</p>`}${cadChips(cad)}</div>
    ${cad.map(programHelp)}
    ${fold("cad-other", "If your CAD isn't listed", html`<p>Most CAD programs can open the <b>DXF</b>, which is in millimeters. SVG, CSV and other formats are under
      <b>More exports</b> beside each spline.</p>`, true)}`;
}
