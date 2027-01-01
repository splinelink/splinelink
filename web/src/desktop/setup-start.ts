// Starts the strip on /buy/ and /print/ (setup-page.ts), but on a phone: it has its own setup, and the home page leads it
// there (public/to-phone.js, which draws the same line).

const PHONE = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;

/** Gives what draws the strip again after this page has changed the store itself: the browser tells only other tabs. */
export async function startSetup(): Promise<() => void> {
  if (PHONE) {
    document.getElementById("dock")!.hidden = true;
    return () => {};
  }
  const m = await import("./setup-page");
  await m.start();
  return m.refresh;
}
