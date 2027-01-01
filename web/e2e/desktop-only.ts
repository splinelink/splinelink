// Photos are measured on the computer page only in desktop-only mode (D9), which is off until the person turns it on
// under Advanced in the Phone column or drops a photo. Tests that measure there, or look at those settings, have it on.
import type { BrowserContext, Page } from "@playwright/test";

export async function desktopOnly<T extends BrowserContext | Page>(at: T): Promise<T> {
  await at.addInitScript(() => {
    try {
      localStorage.setItem("splinelink-desktop:desktop-only", "1");
    } catch { /* about:blank has none */ }
  });
  return at;
}
