// The settings open over the page, on /buy/ and /print/: a press on the strip at the window's bottom edge brings them up
// under it while the page stays where it is (on the home page it scrolls down to them, setup-view.ts). They close on a
// second press, Esc, a click on the page, or scrolling the page on to where they are. The page keeps its length
// meanwhile, so nothing moves under them.

import { $, reducedMotion } from "../ui/dom";

const root = document.documentElement;
/** What had the focus: a cell of the strip, which gets it back. */
let from: HTMLElement | null = null;
let closed = () => {};

export const dockOpen = () => $("dock").classList.contains("open");

/** The strip floats over the page, with none of the settings on the screen yet: only then do they open over it. */
export const floating = () => $("columns").getBoundingClientRect().top >= innerHeight - 1;

/** From the strip at the window's bottom up to its place over the settings, or back down. */
function slide(up: boolean): Animation | null {
  if (reducedMotion()) return null;
  const down = { transform: `translateY(${$("columns").offsetHeight}px)` }, there = { transform: "none" };
  return $("dock").animate(up ? [down, there] : [there, down], { duration: 220, easing: "cubic-bezier(.2, .7, .2, 1)" });
}

export function openDock(): void {
  const dock = $("dock");
  if (dockOpen()) return;
  from = document.activeElement as HTMLElement | null;
  root.style.setProperty("--dock-room", `${$("strip").getBoundingClientRect().height + $("columns").getBoundingClientRect().height}px`);
  dock.classList.add("open");
  $("columns").scrollTop = 0;
  slide(true);
}

/** `atOnce`: the page has come to the settings' own place, or is about to scroll. */
export function closeDock(atOnce = false): void {
  const dock = $("dock");
  if (!dockOpen() || dock.classList.contains("closing")) return;
  const away = atOnce ? null : slide(false);
  const end = () => {
    dock.classList.remove("open", "closing");
    root.style.removeProperty("--dock-room");
    closed();
  };
  if (dock.contains(document.activeElement)) from?.focus({ preventScroll: true });
  if (!away) {
    end();
    return;
  }
  dock.classList.add("closing");
  away.onfinish = end;
}

/** The wheel over the open settings moves them and never the page behind, at their ends and over the strip too. */
function onWheel(ev: WheelEvent): void {
  if (!dockOpen() || ev.ctrlKey) return;
  const c = $("columns"), dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
  const over = c.contains(ev.target as Node), room = dy < 0 ? c.scrollTop : c.scrollHeight - c.clientHeight - c.scrollTop;
  if (over && room > 1) return;
  ev.preventDefault();
  if (!over) c.scrollTop += dy;
}

/** `onClose`: once they have closed, however that was. */
export function wireDock(onClose: () => void): void {
  closed = onClose;
  $("dock").addEventListener("wheel", onWheel, { passive: false });
  document.addEventListener("pointerdown", (ev) => {
    const at = ev.target as Element;
    // Its own question (Unpair?) is over the page, not on it.
    if (dockOpen() && !$("dock").contains(at) && !at.closest("dialog, [popover]")) closeDock();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && dockOpen() && !document.querySelector("dialog[open]")) closeDock();
  });
  // A link to the page it is on (Calibrate the chain, on /print/): to that part of it, out from under the settings.
  $("dock").addEventListener("click", (ev) => {
    const a = (ev.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!a || a.pathname !== location.pathname || a.origin !== location.origin || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    ev.preventDefault();
    from = null;
    closeDock(true);
    const to = a.hash && document.getElementById(a.hash.slice(1));
    const behavior = reducedMotion() ? "auto" : "smooth";
    if (to) to.scrollIntoView({ behavior });
    else scrollTo({ top: 0, behavior });
  });
  // Scrolled on to the end of the page: the settings are there, in their own place.
  addEventListener("scroll", () => {
    if (dockOpen() && document.querySelector("main")!.getBoundingClientRect().bottom < innerHeight - $("strip").offsetHeight) closeDock(true);
  }, { passive: true });
}
