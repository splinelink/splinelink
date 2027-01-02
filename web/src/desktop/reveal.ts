// From the opening to the tool, at the first spline or photo: the strip and the settings slide down to the window's foot, the
// opening slides out to the right, off the drawing, and the list slides in from the left. Only what is seen moves: the
// page is already the tool, and takes clicks.

import { $, reducedMotion } from "../ui/dom";

const MS = 560, EASING = "cubic-bezier(.3, .7, .2, 1)";

/** Called before the page is drawn as the tool: takes what the opening looks like. Gives what plays the change, to be
 * called once it is drawn, or null where there is nothing to show (less motion asked for, or the tool in one column). */
export function leaveOpening(): (() => void) | null {
  const hello = $("hello"), strip = $("strip");
  if (reducedMotion() || matchMedia("(max-width: 820px)").matches) return () => scrollTo(0, 0);
  const at = hello.getBoundingClientRect(), from = strip.getBoundingClientRect().top;
  // A copy of it goes, as the opening itself is gone once the page is drawn. It covers what was above the strip.
  const copy = document.createElement("div");
  copy.className = "leaving";
  copy.inert = true;
  copy.style.top = `${at.top}px`;
  copy.style.height = `${at.height}px`;
  const words = hello.cloneNode(true) as HTMLElement;
  words.removeAttribute("id");
  copy.append(words);
  return () => {
    scrollTo(0, 0);
    document.body.append(copy);
    const timing = { duration: MS, easing: EASING };
    const down = from - strip.getBoundingClientRect().top;
    strip.animate([{ transform: `translateY(${down}px)` }, { transform: "none" }], timing);
    // These lie over the tool on their way.
    const over = { zIndex: 8, backgroundColor: "var(--page)" };
    for (const el of [$("columns"), document.querySelector(".foot")!]) el.animate([{ transform: `translateY(${down}px)`, ...over }, { transform: "none", ...over }], timing);
    document.querySelector(".log")!.animate([{ transform: "translateX(-100%)", zIndex: 7 }, { transform: "none", zIndex: 7 }], timing);
    copy.animate([{ transform: "none" }, { transform: "translateX(100%)" }], { ...timing, fill: "forwards" }).onfinish = () => copy.remove();
  };
}
