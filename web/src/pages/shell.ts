// The header and footer of every page but the phone's (/, /print/, /buy/, /about/, /faq/, /privacy/, /support/; the phone's
// /phone/calibrate/ has the name and the chain alone), and the phone page's links to the others. Written into the pages
// when they are built (vite.config.ts pageShell puts them where a page says <!--header-->, <!--footer--> and
// <!--site-links-->), so there is one source and nothing to wait for. Their look: src/styles/bars.css.
// public/404.html, served as it is, repeats them with absolute addresses (shell.test.ts checks that it does).

import { HERO_CHAIN, HERO_PINS } from "../opening/motion";
import { STRIP_PITCH, stripSvg } from "../phone/drawings";

export const SOURCE = "https://github.com/splinelink/splinelink";

export type Page = "home" | "print" | "buy" | "about" | "faq" | "privacy" | "support" | "phone" | "phone/calibrate";

const link = (here: Page, to: Page, text: string): string => {
  if (here === to) return `<a href="./" aria-current="page">${text}</a>`;
  return `<a href="${here === "home" ? "" : "../"}${to === "home" ? "" : `${to}/`}">${text}</a>`;
};

/** The header's links, each as wide as when it is the current one, so that they stay in place from page to page (bars.css).
 * The way back to the splines is the one in orange. */
const navLinks = (here: Page): string => ([["home", "Splines"], ["print", "Print"], ["buy", "Buy"]] as const)
  .map(([to, text]) => link(here, to, text).replace("<a ", `<a ${to === "home" && here !== "home" ? 'class="back" ' : ""}data-t="${text}" `)).join("");

/** The whole chain, laid straight, as the home page draws its own (desktop/side-view.ts renderChainMark). */
const chain = (): string => stripSvg(HERO_CHAIN, HERO_PINS, HERO_PINS * STRIP_PITCH);

/** The link's state, which the home page's script fills in and turns on. Off on the other pages that have it. */
function pill(here: Page): string {
  if (here !== "home" && here !== "buy" && here !== "print") return "";
  const off = here === "home" ? "" : " hidden";
  return `
  <button class="link-state" id="link-state" type="button" aria-expanded="false" aria-controls="pair-panel"${off}><span class="lamp" id="lamp"></span><span
    id="link-text" role="status">Starting…</span><span id="link-wait" class="mono"></span></button>
  <button class="btn small" id="retry" type="button" hidden>Retry now</button>`;
}

const PICK = `
  <label class="btn cap" id="pick-label" hidden title="Or drop a photo anywhere on this page"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></svg>Measure a photo…<input type="file" id="pick" accept="image/*,.heic,.heif" class="file"></label>`;

export function pageHeader(here: Page): string {
  // On the phone's own wizard the name goes back to the phone page, and there is nowhere else to go.
  const phone = here === "phone/calibrate", name = "spline<span>·</span>link";
  return `<header class="top">
  ${here === "home" ? `<h1 class="mark" aria-label="splinelink">${name}</h1>`
    : `<a class="mark" href="../" aria-label="splinelink, ${phone ? "back to the phone page" : "the home page"}">${name}</a>`}
  ${here === "home" ? '<div class="top-chain" id="chain-mark"></div>' : `<div class="top-chain">${chain()}</div>`}${pill(here)}${here === "home" ? PICK : ""}${phone ? "" : `
  <nav aria-label="Pages">${navLinks(here)}</nav>`}
</header>`;
}

/** The links of every footer, and of the phone page. */
const siteLinks = (here: Page): string => `${link(here, "print", "Print your own")}${link(here, "buy", "Buy a chain")}${
  link(here, "about", "About")}${link(here, "faq", "FAQ")}${link(here, "privacy", "Privacy")}${link(here, "support", "Support")}<a href="${SOURCE}">Source</a>`;

export function pageFooter(here: Page, build: string): string {
  const links = here === "phone/calibrate" ? "" : `<nav aria-label="splinelink pages">${siteLinks(here)}</nav>`;
  // In Fusion's palette the home page has these in place of the links (desktop/style.css).
  const palette = here === "home" ? '<span id="addin-name"></span><span id="relay-name" hidden></span>' : "";
  return `<footer class="foot">${links}<span id="build">${build}</span>${palette}</footer>`;
}

/** The phone page's links, near its foot and in its own look (phone/phone.css). */
export const phoneLinks = (): string => `<nav class="site" aria-label="splinelink pages">${siteLinks("phone")}</nav>`;
