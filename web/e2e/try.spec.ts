// Trying the site without a chain (src/desktop/try.ts, D48), in the built site: the desktop page's chain on the screen,
// posed, and the real phone page beside it, paired through the dev relay, which measures a screenshot of the page in
// place of a photo of the screen. So whatever else the page shows must not look like a rim. The curve that comes back
// is told from others by the pose, and deleted on leaving, on both pages, unless it is kept.
// Screenshots: test-results/try/.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { startDevRelay, type DevRelay } from "../relay/dev-relay";
import type { Curve } from "../src/relay/messages";
import { skipIntro } from "./skip-intro";

const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../test-results/try");
const shot = (name: string) => path.join(SHOTS, `${name}.png`);
let relay: DevRelay;
test.beforeAll(async () => { relay = await startDevRelay({ port: 0 }); });
test.afterAll(async () => { await relay?.close(); });

const step = (page: Page, key: string) => page.locator(`[data-try="${key}"]`);
const tiles = (page: Page) => page.locator("#list .tile[data-id]");
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("splinelink-desktop:inbox") ?? "[]") as Curve[]);
const pins = (page: Page) => page.locator(".try-pic .pin").evaluateAll((all) =>
  all.map((c) => [Number(c.getAttribute("cx")), Number(c.getAttribute("cy"))] as const));

/** Drag a pin of the chain on the screen by so many pixels. */
async function dragPin(page: Page, k: number, dx: number, dy: number): Promise<void> {
  const b = (await page.locator(`.try-pic .pin[data-pin="${k}"]`).boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await expect(page.locator(".try-pic svg")).toHaveClass("held");
  await page.mouse.up();
  await expect(page.locator(".try-pic svg")).not.toHaveClass("held");
}

/** A phone with nothing on it but its lens, paired by the code the page shows. */
async function phoneOn(ctx: BrowserContext, desktop: Page): Promise<Page> {
  await skipIntro(ctx);
  await ctx.addInitScript(() => {
    const key = "splinelink-phone:phone-settings";
    if (location.protocol.startsWith("http") && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ savedFocal35: 26 }));
  });
  const phone = await ctx.newPage();
  phone.on("dialog", (d) => void d.accept());
  await phone.goto((await desktop.locator(".try-side [data-pair-link]").textContent())!);
  return phone;
}

const phoneTiles = (phone: Page) => phone.locator("#photos .tile");
/** Scan: the page as it is on the screen, as the phone's photo. */
async function scan(desktop: Page, phone: Page, name: string): Promise<void> {
  const before = await phoneTiles(phone).count(), file = shot(name);
  await desktop.screenshot({ path: file });
  await phone.setInputFiles("#choose", file);
  await expect(phoneTiles(phone)).toHaveCount(before + 1, { timeout: 30_000 });
  await expect(phoneTiles(phone).first()).toHaveAttribute("data-status", "done", { timeout: 60_000 });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`${colorScheme}: pair, scan the chain off the screen, pose it again, keep one curve and leave without the other`, async ({ browser }) => {
    const errors: string[] = [];
    const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme });
    const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
    const phoneCtx = await browser.newContext(pixel);
    try {
      const desktop = await deskCtx.newPage();
      desktop.on("pageerror", (e) => errors.push(e.message));
      await desktop.goto(`./?relay=${encodeURIComponent(relay.url)}`);
      await desktop.getByRole("link", { name: "Try it with a virtual chain" }).click();
      await expect(desktop.locator(".try-side svg.qr")).toBeInViewport({ ratio: 1 });
      await expect(desktop.locator(".try-pic .pin")).toHaveCount(13);
      await expect(step(desktop, "phone")).toHaveClass("now");
      await desktop.screenshot({ path: shot(`${colorScheme}-unpaired`) });

      const phone = await phoneOn(phoneCtx, desktop);
      phone.on("pageerror", (e) => errors.push(e.message));
      await expect(step(desktop, "phone")).toHaveClass("done");
      await expect(step(desktop, "scan")).toHaveClass("now");
      await expect(desktop.locator(".try-side svg.qr")).toHaveCount(0);        // Scan would read it

      // The set pose, scanned.
      await scan(desktop, phone, `${colorScheme}-scanned`);
      await expect(step(desktop, "curve")).toHaveClass("done", { timeout: 15_000 });
      await expect(desktop.locator(".try-pic .found circle")).toHaveCount(13);
      const [curve] = await stored(desktop);
      expect(curve!.warnings).toEqual([]);
      await desktop.waitForTimeout(600);                                       // it fades in
      await desktop.screenshot({ path: shot(`${colorScheme}-result`) });

      // Posed again, the curve goes; the new pose is scanned, and moved before its curve arrives.
      const was = await pins(desktop);
      await dragPin(desktop, 12, -160, -130);
      await dragPin(desktop, 0, 0, -290);                                      // over the words in the corner
      const posed = await pins(desktop);
      expect(posed).not.toEqual(was);
      await expect(desktop.locator(".try-pic .found")).toHaveCount(0);
      await expect(step(desktop, "scan")).toHaveClass("now");
      const file = shot(`${colorScheme}-posed`);
      await desktop.screenshot({ path: file });
      await dragPin(desktop, 6, 30, 40);
      await phone.setInputFiles("#choose", file);
      await expect(step(desktop, "curve")).toHaveClass("done", { timeout: 90_000 });
      expect(await pins(desktop), "back as it was photographed").toEqual(posed);
      expect((await stored(desktop)).length).toBe(2);
      await expect(phoneTiles(phone)).toHaveCount(2);

      // Kept: it is an ordinary curve, on show; the other one goes, here and on the phone.
      await desktop.getByRole("button", { name: "Keep the spline" }).click();
      expect(new URL(desktop.url()).hash).toBe("");
      await expect(desktop.locator(".view")).toHaveAttribute("aria-label", "Test spline");
      await expect(tiles(desktop)).toHaveCount(1);
      await expect(phoneTiles(phone)).toHaveCount(1);
      await desktop.reload();
      await expect(tiles(desktop)).toHaveCount(1);
      expect(errors).toEqual([]);
    } finally {
      await deskCtx.close();
      await phoneCtx.close();
    }
  });
}

test("left without keeping: both pages are as before a first curve, also when the page was closed instead", async ({ browser }) => {
  const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
  const phoneCtx = await browser.newContext(pixel);
  try {
    const desktop = await deskCtx.newPage();
    const address = `./?relay=${encodeURIComponent(relay.url)}`;
    await desktop.goto(address);
    await desktop.goto(`${address}#try`);
    const phone = await phoneOn(phoneCtx, desktop);
    await expect(step(desktop, "phone")).toHaveClass("done");
    for (const [i, pose] of ["Arc", "Hook"].entries()) {
      await desktop.getByRole("button", { name: pose }).click();
      await scan(desktop, phone, pose);
      await expect(step(desktop, "curve")).toHaveClass("done", { timeout: 15_000 });
      if (i === 0) {
        await desktop.goBack();                                                // as Close does
        await expect(desktop.locator("#toast")).toHaveText("Deleted the test spline.");
        await expect(desktop.locator("#hello .next")).toBeVisible();
        await expect(tiles(desktop)).toHaveCount(0);
        await expect(phoneTiles(phone)).toHaveCount(0);
        await expect(phone.locator("#setup")).toBeVisible();
        await desktop.locator("#hello .next a").click();                       // the opening leads back
      }
    }
    // A reload keeps it, with the curve; the tab closed, the next visit deletes the curve.
    await desktop.reload();
    await desktop.getByRole("button", { name: "Hook" }).click();
    await expect(step(desktop, "curve")).toHaveClass("done");
    await desktop.close();
    const next = await deskCtx.newPage();
    await next.goto(address);
    await expect(next.locator("#hello .next")).toBeVisible();
    await expect(phoneTiles(phone)).toHaveCount(0, { timeout: 15_000 });
  } finally {
    await deskCtx.close();
    await phoneCtx.close();
  }
});

test("another photo is an ordinary curve, and the page says that it isn't this chain; Close, and the keys", async ({ browser }) => {
  const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
  const phoneCtx = await browser.newContext(pixel);
  try {
    const desktop = await deskCtx.newPage();
    await desktop.goto(`./?relay=${encodeURIComponent(relay.url)}#try`);
    const phone = await phoneOn(phoneCtx, desktop);
    await expect(step(desktop, "phone")).toHaveClass("done");
    // An arrow key moves the pin that has the focus.
    const before = await pins(desktop);
    await desktop.locator('.try-pic .pin[data-pin="0"]').focus();
    await desktop.keyboard.press("Shift+ArrowDown");
    const after = await pins(desktop);
    expect(after[0]![1] - before[0]![1]).toBeGreaterThan(0.2);
    // A photo of the hook, and the page opened again: it has never had that pose, as far as it knows.
    await desktop.getByRole("button", { name: "Hook" }).click();
    await desktop.screenshot({ path: shot("Hook") });
    await desktop.reload();
    await expect(step(desktop, "phone")).toHaveClass("done");
    await phone.setInputFiles("#choose", shot("Hook"));
    await expect(desktop.locator("[data-try-stray]")).toContainText("Hook.png doesn't match this chain", { timeout: 90_000 });
    await expect(step(desktop, "scan")).toHaveClass("now");
    await desktop.getByRole("button", { name: "Close" }).click();
    await expect(tiles(desktop)).toHaveCount(1);
    await expect(desktop.locator(".view")).toHaveAttribute("aria-label", "Hook.png");
    await expect(desktop.locator("body")).not.toHaveClass(/trying/);
  } finally {
    await deskCtx.close();
    await phoneCtx.close();
  }
});

test("a narrow window has the chain over the steps; the Fusion palette has none of it", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1000 });
  await page.goto("./#try");
  await expect(page.locator(".try-pic .pin")).toHaveCount(13);
  await page.screenshot({ path: shot("narrow"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
  await page.goto("./?fusion#try");
  await expect(page.locator("#main .welcome")).toBeVisible();
  await expect(page.locator(".try-pic")).toHaveCount(0);
});
