// The strip and the settings on /buy/ and /print/ (src/desktop/setup-page.ts, dock.ts): floating over the page, opened over
// it, and at its end as on the home page. Pairing from there is in desktop-paired.spec.ts; the home page's own strip in
// desktop-setup.spec.ts.

import { devices, expect, test, type Page } from "@playwright/test";

const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;
const scrolled = (page: Page) => page.evaluate(() => scrollY);
/** Press it where it is on the screen: Playwright's own click scrolls to where a sticky element would be. */
const press = async (page: Page, sel: string) => {
  const b = await box(page, sel);
  await page.mouse.click(b.x + 40, b.y + b.height / 2);
};
const bottomOfStrip = async (page: Page) => { const b = await box(page, "#strip"); return b.y + b.height; };

for (const at of ["buy", "print"]) {
  test(`/${at}/: the strip floats over the page, opens over it, and leads into the settings at its end`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`./${at}/`);
    await expect(page.locator("#strip [data-cell]")).toHaveText([/Not set/, /Not paired/, /Not picked/]);
    expect(await bottomOfStrip(page)).toBeCloseTo(768, 0);
    await page.mouse.move(600, 300);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => scrolled(page)).toBe(400);
    expect(await bottomOfStrip(page)).toBeCloseTo(768, 0);

    // Opened at a step: over the page, which stays where it is and as long as it was.
    const length = await page.evaluate(() => document.documentElement.scrollHeight);
    await press(page, '[data-cell="phone"]');
    await expect(page.locator('[data-col="phone"]')).toBeFocused();
    await expect(page.locator(".updown")).toHaveText("Close ↓");
    await expect(page.locator('[data-col="phone"] svg.qr')).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => { const b = await box(page, "#columns"); return Math.round(b.y + b.height); }).toBe(768);
    expect([await scrolled(page), await page.evaluate(() => document.documentElement.scrollHeight)]).toEqual([400, length]);

    // The wheel over it moves the settings and never the page; over the page, the page.
    await page.locator('.chip[data-prog="fusion"]').click();
    await expect(page.locator('[data-fold="cad-fusion"]')).toHaveAttribute("open", "");
    await page.locator('[data-fold="cad-fusion"] li').first().waitFor();
    expect(await page.locator('[data-fold="cad-fusion"] a[download]').getAttribute("href")).toBe("../splinelink-fusion-addin.zip");
    await page.evaluate(() => { document.getElementById("columns")!.scrollTop = 0; });
    await page.mouse.move(600, 700);
    await page.mouse.wheel(0, 3000);
    await expect.poll(() => page.evaluate(() => document.getElementById("columns")!.scrollTop)).toBeGreaterThan(20);
    await page.mouse.wheel(0, 3000);
    await page.waitForTimeout(200);
    expect(await scrolled(page)).toBe(400);
    await page.mouse.move(600, 60);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => scrolled(page)).toBe(500);

    // Closed by Esc, by the same cell again, and by a click on the page.
    await page.keyboard.press("Escape");
    await expect(page.locator(".dock.open")).toHaveCount(0);
    await expect(page.locator('[data-cell="phone"]')).toBeFocused();
    await press(page, '[data-cell="cad"]');
    await expect(page.locator(".dock.open")).toHaveCount(1);
    await page.waitForTimeout(300);
    await press(page, '[data-cell="cad"]');
    await expect(page.locator(".dock.open")).toHaveCount(0);
    await press(page, '[data-cell="chain"]');
    await expect(page.locator(".dock.open")).toHaveCount(1);
    await page.mouse.click(20, 100);
    await expect(page.locator(".dock.open")).toHaveCount(0);

    // On to the end of the page: the settings, with the strip as their heading; open ones settle into their place there.
    await press(page, '[data-cell="chain"]');
    await expect(page.locator(".dock.open")).toHaveCount(1);
    await page.mouse.move(600, 60);
    await page.mouse.wheel(0, 30000);
    await expect(page.locator(".dock.open")).toHaveCount(0);
    // No taller than what is in them, so no empty window under them.
    await expect.poll(async () => { const f = await box(page, "footer.foot"); return Math.round(f.y + f.height); }).toBe(768);
    const spare = await page.evaluate(() => document.getElementById("columns")!.getBoundingClientRect().bottom
      - Math.max(...[...document.querySelectorAll(".colb")].map((c) => c.getBoundingClientRect().bottom)));
    expect(spare).toBeLessThan(40);
    await expect(page.locator('[data-step="get"] h3')).toBeInViewport();
    await expect(page.locator("footer.foot")).toBeInViewport();
    await expect(page.locator(".updown")).toHaveText("Top ↑");
    await press(page, ".updown");
    await expect.poll(() => scrolled(page)).toBe(0);
  });
}

test("/print/: a link in the open settings to the wizard leads to it, out from under them; a chain measured there shows in the strip", async ({ page }) => {
  await page.goto("./print/");
  await press(page, '[data-cell="chain"]');
  await page.locator('[data-step="get"]').getByRole("link", { name: "calibrate it" }).click();
  await expect(page.locator(".dock.open")).toHaveCount(0);
  await expect(page.locator("#calibrate")).toBeInViewport();
  const wiz = page.locator("section.wizard");
  for (const reading of ["125.16", "107.74", "8.84\n8.86\n8.88\n8.89\n8.90\n8.91\n8.93\n8.90"]) {
    await wiz.locator("[data-field]").fill(reading);
    await wiz.locator('[data-act="next"]').click();
  }
  await expect(page.locator('[data-cell="chain"]')).toHaveAttribute("aria-label", "Chain: 12.94 mm");
});

test("a narrow window: the strip opens one column over the page, and nothing is wider than it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./buy/");
  await press(page, '[data-cell="phone"]');
  await expect(page.locator(".dock.open .col.open")).toHaveAttribute("data-col", "phone");
  await expect(page.locator('[data-col="phone"] svg.qr')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("a phone has none of it: its setup is on the phone page", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ ...devices["iPhone 13"], defaultBrowserType: undefined, baseURL } as Parameters<typeof browser.newContext>[0]);
  try {
    const page = await ctx.newPage();
    for (const at of ["buy", "print"]) {
      await page.goto(`./${at}/`);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("#dock")).toBeHidden();
      await expect(page.locator("#link-state")).toBeHidden();
    }
  } finally {
    await ctx.close();
  }
});
