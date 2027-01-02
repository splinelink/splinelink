// The desktop page round the tool (src/desktop/setup-view.ts, D38): the opening words and the demo on a first visit,
// the strip, and the settings under it in three columns. What a paired phone changes is in desktop-paired.spec.ts, the
// programs' steps and the wheel over a photo in desktop.spec.ts, the links to the other pages in pages.spec.ts.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { storedSpline, withSpline } from "./with-spline";
import { desktopOnly } from "./desktop-only";

const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../test-results/desktop-setup");
const cell = (page: Page, key: string) => page.locator(`[data-cell="${key}"]`);
const col = (page: Page, key: string) => page.locator(`[data-col="${key}"]`);
const scrolled = (page: Page) => page.evaluate(() => scrollY);
/** A phone has paired with this computer. */
const paired = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("splinelink-desktop:phone", JSON.stringify({ device: "iPhone, Safari", at: "" })));
/** Press the strip's last key where it is on the screen: Playwright's own click scrolls to where a sticky element would be. */
const pressUpDown = async (page: Page) => {
  const box = (await page.locator(".updown").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

test("a first visit: the demo, the strip and all three steps on one screen", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("./");
  await expect(page.locator("#hello .hero-title")).toHaveText("A ruler for curves.");
  await expect(page.locator(".layout")).toBeHidden();
  for (const [key, title] of [["chain", "Get a chain"], ["phone", "Pair your phone"], ["cad", "Pick your CAD"]] as const) {
    await expect(col(page, key).locator(".step h3")).toContainText(title);
    await expect(col(page, key).locator(".step")).toBeInViewport({ ratio: 1 });
  }
  await expect(page.locator("#strip [data-cell]")).toHaveText([/Not set/, /Not paired/, /Not picked/]);
  await page.screenshot({ path: path.join(SHOTS, "first-visit.png") });

  // The demo: a thing's steps in turn, then the next thing, and Pause holds it.
  const demo = page.locator("#hello .demo");
  await expect(demo.locator(".makes")).toHaveText("Ukulele → a stand");
  await expect(demo.locator(".steps .on")).toHaveText("Photograph", { timeout: 8000 });
  await expect(demo.locator(".found")).toBeVisible();
  await expect(demo.locator(".steps .on")).toHaveText("Into CAD", { timeout: 8000 });
  await expect(demo.locator(".steps .on")).toHaveText("Wrap", { timeout: 8000 });
  await expect(demo.locator(".makes")).toHaveText("Dashboard → a gauge pod");
  await demo.getByRole("button", { name: "Banister" }).click();
  await expect(demo.locator(".makes")).toHaveText("Banister → a gate mount");
  await demo.getByRole("button", { name: "Pause" }).click();
  const held = await demo.locator(".steps").innerHTML();
  await page.waitForTimeout(500);
  expect(await demo.locator(".steps").innerHTML()).toBe(held);
  await expect(demo.getByRole("button", { name: "Play" })).toBeVisible();

  // CAD picked: its step goes, the cell fills, and the programs' steps are headings under the chips.
  for (const p of ["fusion", "openscad"]) await col(page, "cad").locator(`.chip[data-prog="${p}"]`).click();
  await expect(cell(page, "cad")).toHaveAttribute("aria-label", "CAD: Fusion, OpenSCAD");
  await expect(col(page, "cad").locator(".step")).toHaveCount(0);
  await expect(col(page, "cad").locator(".fold summary")).toHaveText(["Fusion", "OpenSCAD", "If your CAD isn't listed"]);
  await page.reload();
  await expect(cell(page, "cad")).toHaveAttribute("aria-label", "CAD: Fusion, OpenSCAD");
  await expect(col(page, "cad").locator(".fold[open]")).toHaveCount(0);
});

test("with a spline: the tool fills the first screen, the strip leads down to the settings and back up", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await paired(page);
  await withSpline(page);
  await page.goto("./");
  await expect(page.locator("#hello .demo")).toHaveCount(0);
  await expect(page.locator("#main .view")).toBeVisible();
  await expect(page.locator(".leaving")).toHaveCount(0);                 // it was there when the page opened: nothing slides
  const strip = page.locator("#strip"), updown = page.locator(".updown");
  const bottom = async () => { const b = (await strip.boundingBox())!; return b.y + b.height; };
  expect(await bottom()).toBeCloseTo(768, 0);                   // the first screen's bottom edge
  await expect(updown).toHaveText("Settings ↓");
  await pressUpDown(page);
  await expect(updown).toHaveText("Splines ↑");
  // To the page's end, which is where the settings end: as tall as what is in them, with no empty window under them.
  await expect.poll(async () => { const f = (await page.locator("footer.foot").boundingBox())!; return Math.round(f.y + f.height); }).toBe(768);
  expect(await page.evaluate(() => document.getElementById("columns")!.getBoundingClientRect().bottom
    - Math.max(...[...document.querySelectorAll(".colb")].map((c) => c.getBoundingClientRect().bottom)))).toBeLessThan(40);
  await expect(col(page, "chain")).toBeInViewport();
  await page.screenshot({ path: path.join(SHOTS, "settings.png") });
  await pressUpDown(page);
  await expect.poll(() => scrolled(page)).toBe(0);
  await expect(updown).toHaveText("Settings ↓");
  // By keyboard, and by a cell.
  await updown.focus();
  await page.keyboard.press("Enter");
  await expect(updown).toHaveText("Splines ↑");
  await page.keyboard.press("Enter");
  await expect.poll(() => scrolled(page)).toBe(0);
  await cell(page, "phone").click();
  await expect(col(page, "phone")).toBeFocused();
  await expect(col(page, "phone").locator('[data-row="Phone"] td')).toHaveText("iPhone, Safari");
});

test("in desktop-only mode, Advanced has the settings for photos measured here: closed until it is opened, and open as the page is drawn again", async ({ page }) => {
  await paired(await desktopOnly(page));
  await page.goto("./");
  const advanced = col(page, "chain").locator('[data-fold="chain-more"]');
  await expect(advanced).not.toHaveAttribute("open", "");
  await advanced.locator("summary").click();
  await advanced.locator('[data-set="pins"]').fill("14");
  await advanced.locator('[data-set="pins"]').press("Tab");
  await advanced.locator('[data-set="colours"]').selectOption("orange");
  await expect(advanced).toHaveAttribute("open", "");
  await page.reload();
  await advanced.locator("summary").click();
  await expect(advanced.locator('[data-set="pins"]')).toHaveValue("14");
  await expect(advanced.locator('[data-set="colours"]')).toHaveValue("orange");
  await expect(advanced.locator('[data-set="chain"]')).toHaveValue("snap");
});

test("the first spline: the opening slides out to the right, the list in from the left and the strip down, once the person can see it", async ({ page, context }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await paired(page);
  const other = await context.newPage();                       // a spline arrives in another tab: this one follows
  await other.goto("./print/");
  const arrives = () => other.evaluate((c) => localStorage.setItem("splinelink-desktop:inbox", JSON.stringify([c])), storedSpline());
  const gone = () => other.evaluate(() => localStorage.setItem("splinelink-desktop:inbox", "[]"));
  const hide = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  const strip = async () => (await page.locator("#strip").boundingBox())!.y;
  await page.goto("./");
  await expect(page.locator("#hello .demo")).toBeVisible();     // a phone alone doesn't end it
  const before = await strip();
  expect(before).toBeLessThan(600);

  // Out of sight: the page waits.
  await hide(true);
  await arrives();
  await expect(page.locator(".tile[data-id]")).toHaveCount(1);
  await expect(page.locator("#hello .demo")).toBeVisible();
  await hide(false);
  const leaving = page.locator(".leaving");
  await expect(leaving).toHaveCount(1);
  // Held half way: each is on its way, and the tool under them is there to be used.
  await page.evaluate(() => { for (const a of document.getAnimations()) if (!(a instanceof CSSAnimation || a instanceof CSSTransition)) { a.pause(); a.currentTime = 120; } });
  const now = await strip();
  expect(now).toBeGreaterThan(before);
  expect(now).toBeLessThan(711);
  expect((await leaving.boundingBox())!.x).toBeGreaterThan(100);
  expect((await page.locator(".log").boundingBox())!.x).toBeLessThan(-20);
  await page.screenshot({ path: path.join(SHOTS, "first-spline.png") });
  await page.evaluate(() => { for (const a of document.getAnimations()) a.play(); });
  await expect(leaving).toHaveCount(0);
  await expect.poll(strip).toBe(711);
  await expect(page.locator("#main .view")).toHaveAttribute("aria-label", "IMG_0001.jpg");

  // The last one deleted: the opening is back. With less motion asked for, it goes at once.
  await gone();
  await expect(page.locator("#hello .demo")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await arrives();
  await expect(page.locator("#main .view")).toBeVisible();
  await expect(leaving).toHaveCount(0);
});

test("a narrow window: the columns are three headings, one open at a time", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const open = page.locator(".col.open");
  await expect(open).toHaveAttribute("data-col", "chain");
  await col(page, "phone").locator(".colh").click();
  await expect(open).toHaveCount(1);
  await expect(open).toHaveAttribute("data-col", "phone");
  await expect(col(page, "phone").locator("svg.qr")).toBeVisible();
  await expect(col(page, "chain").locator(".colb")).toBeHidden();
  await cell(page, "cad").click();
  await expect(open).toHaveAttribute("data-col", "cad");
  await col(page, "cad").locator(".colh").click();
  await expect(open).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("the Fusion palette has none of it", async ({ page }) => {
  await page.goto("./?fusion");
  await expect(page.locator("body")).toHaveClass(/fusion/);
  for (const id of ["#hello", "#strip", "#columns"]) await expect(page.locator(id)).toBeHidden();
});

/** A picture of a state at both widths, in light and dark. */
async function shots(page: Page, name: string): Promise<void> {
  const was = page.viewportSize()!;
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 768 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.screenshot({ path: path.join(SHOTS, `${name}-${width}-${colorScheme}.png`), fullPage: true });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize(was);
}

const mode = (page: Page) => page.getByRole("checkbox", { name: "Desktop-only mode" });
const openAdvanced = (page: Page) => col(page, "phone").locator('[data-fold="phone-more"] summary').click();
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(`splinelink-desktop:${k}`), key);

test("desktop-only mode: off until its toggle is on, which shows Measure a photo and its settings and asks for no phone", async ({ page, context }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("./");
  await expect(cell(page, "phone")).toHaveAttribute("aria-label", "Phone: Not paired");
  await expect(page.locator("#pick-label")).toBeHidden();
  await expect(page.locator('[data-fold="chain-more"]')).toHaveCount(0);
  await openAdvanced(page);
  await expect(mode(page)).not.toBeChecked();
  await expect(page.locator("#columns [data-set]")).toHaveCount(0);
  await shots(page, "desktop-only-off");
  const other = await context.newPage();                       // another tab follows
  await other.goto("./");

  await mode(page).check();
  for (const p of [page, other]) {
    // Its key is in the opening's place on a first visit, and in the header after that.
    await expect(p.getByRole("button", { name: "Choose a photo…" })).toBeVisible();
    await expect(p.locator("#pick-label")).toBeHidden();
    await expect(cell(p, "phone")).toHaveAttribute("aria-label", "Phone: Desktop only");
    await expect(cell(p, "phone")).toHaveClass(/done/);
  }
  await expect(page.locator('[data-step="pair"]')).toHaveCount(0);
  await expect(page.locator('[data-set="focal"]')).toBeVisible();
  await expect(page.locator('[data-fold="chain-more"]')).toHaveCount(1);
  // The phone can still be paired, and the opening's place says what to do with a photo.
  await expect(page.locator('[data-fold="phone-pair"] svg.qr')).toBeHidden();
  await page.locator('[data-fold="phone-pair"] summary').click();
  await expect(page.locator('[data-fold="phone-pair"] svg.qr')).toBeVisible();
  await page.locator('[data-fold="phone-pair"] summary').click();
  await expect(page.locator("#hello .demo")).toHaveCount(0);
  await expect(page.locator("#hello h2")).toHaveText("Measure a photo on this computer");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose a photo…" }).click();
  await chooser;
  await shots(page, "desktop-only-on");
  await page.reload();
  await expect(page.locator("#hello h2")).toHaveText("Measure a photo on this computer");

  await openAdvanced(page);
  await mode(page).uncheck();
  for (const p of [page, other]) {
    await expect(p.locator("#pick-label")).toBeHidden();
    await expect(p.locator('[data-step="pair"] svg.qr')).toBeVisible();
    await expect(p.locator("#hello .demo")).toBeVisible();
  }
  expect(await stored(page, "desktop-only")).toBeNull();
});

/** Files dropped on the page, as the browser delivers a drag from the desktop: all of it, or the kinds of event given. */
const drag = (page: Page, files: { name: string; type: string }[], kinds = ["dragenter", "dragover", "drop"]) => page.evaluate(([files, kinds]) => {
  const dt = new DataTransfer();
  for (const f of files) dt.items.add(new File(["not really a photo"], f.name, { type: f.type }));
  for (const kind of kinds) document.body.dispatchEvent(new DragEvent(kind, { dataTransfer: dt, bubbles: true, cancelable: true }));
}, [files, kinds] as const);

test("a photo dropped on the page is measured and turns desktop-only mode on; another kind of file changes nothing", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("./");
  const toast = page.locator("#toast"), draft = page.locator(".tile.draft");
  await expect(cell(page, "phone")).toHaveAttribute("aria-label", "Phone: Not paired");
  await drag(page, [{ name: "a.jpg", type: "image/jpeg" }], ["dragenter"]);
  await expect(page.locator("#drop-hint")).toBeVisible();
  await drag(page, [{ name: "a.jpg", type: "image/jpeg" }], ["dragleave"]);
  await expect(page.locator("#drop-hint")).toBeHidden();

  await drag(page, [{ name: "notes.txt", type: "text/plain" }]);
  await expect(toast).toHaveText("notes.txt isn't a photo. To measure a curve on this computer, drop a photo of the chain.");
  await expect(draft).toHaveCount(0);
  await expect(page.locator("#pick-label")).toBeHidden();
  expect(await stored(page, "desktop-only")).toBeNull();

  // A HEIC often comes with no type. What the files are measured as is in desktop.spec.ts.
  await drag(page, [{ name: "notes.txt", type: "text/plain" }, { name: "IMG_1.HEIC", type: "" }]);
  await expect(draft).toHaveAttribute("aria-label", /^IMG_1\.HEIC/);
  await expect(toast).toHaveText("Desktop-only mode is now on. To turn the mode off, open Advanced in the Phone column.");
  await expect(toast).toHaveClass(/on/);
  await expect(page.locator("#pick-label")).toBeVisible();
  await expect(cell(page, "phone")).toHaveAttribute("aria-label", "Phone: Desktop only");
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, "desktop-only-dropped.png") });

  // Turned off, the open photo stays; the next one turns the mode on again, in one toast with what became of this one.
  await openAdvanced(page);
  await mode(page).uncheck();
  await expect(page.locator("#pick-label")).toBeHidden();
  await expect(page.locator("#columns [data-set]")).toHaveCount(0);
  await expect(draft).toHaveCount(1);
  await expect(page.locator(".here")).toBeVisible();
  await drag(page, [{ name: "b.png", type: "image/png" }]);
  await expect(draft).toHaveAttribute("aria-label", /^b\.png/);
  await expect(toast).toHaveText("IMG_1.HEIC wasn't added. Measuring b.png instead. Desktop-only mode is now on. To turn the mode off, open Advanced in the Phone column.");
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.locator("#hello h2")).toHaveText("Measure a photo on this computer");
});

test("I've ordered one: the chain is on its way and the phone is next; taken back, the step to get one is there again", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  await col(page, "chain").getByRole("button", { name: "I've ordered one" }).click();
  await expect(cell(page, "chain")).toHaveAttribute("aria-label", "Chain: On its way");
  await expect(cell(page, "chain")).toHaveClass(/half/);
  await expect(page.locator(".col.open")).toHaveAttribute("data-col", "phone");
  await expect(col(page, "phone")).toBeFocused();
  await page.screenshot({ path: path.join(SHOTS, "ordered-next-is-phone.png") });
  await col(page, "chain").locator(".colh").click();
  const step = col(page, "chain").locator(".step");
  await expect(step.locator("h3")).toContainText("Your chain is on its way");
  await expect(step).toContainText("scan the code on its card with your phone. Until then, you can set up your phone and pick your CAD program.");
  await shots(page, "ordered");
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.reload();
  await expect(cell(page, "chain")).toHaveAttribute("aria-label", "Chain: On its way");
  await step.getByRole("button", { name: "I haven't ordered one" }).click();
  await expect(cell(page, "chain")).toHaveAttribute("aria-label", "Chain: Not set");
  await expect(step.getByRole("button", { name: "I've ordered one" })).toBeFocused();
  expect(await stored(page, "chain-ordered")).toBeNull();
});

test("I've ordered one, with a phone paired on the design's numbers: on its way until a calibrated chain is there, and not again after it", async ({ page, context }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await paired(page);
  await page.addInitScript(() => {
    if (localStorage.getItem("splinelink-desktop:phone-chain") === null) localStorage.setItem("splinelink-desktop:phone-chain", "");
  });
  await page.goto("./");
  await expect(cell(page, "chain")).toHaveAttribute("aria-label", "Chain: 13 mm · not calibrated");
  await shots(page, "calibrate-or-ordered");
  await col(page, "chain").getByRole("button", { name: "I've ordered one" }).click();
  await expect(cell(page, "chain")).toHaveAttribute("aria-label", "Chain: On its way");
  await expect(col(page, "chain").locator('[data-step="calibrate"]')).toHaveCount(0);
  await expect(col(page, "chain").locator(".step")).toContainText("Until then, you can pick your CAD program.");
  await expect(page.locator("#hello .next [role=status]")).toHaveText("On iPhone, open the splinelink page that appeared when you scanned the code.");
  await shots(page, "ordered-paired");

  // The card scanned with the phone, as another tab hears it first.
  const other = await context.newPage();
  await other.goto("./print/");
  await other.evaluate(() => localStorage.setItem("splinelink-desktop:phone-chain", "1;base=snap;p=12.987;d=8.78;k=e"));
  await expect(cell(page, "chain")).toHaveAttribute("aria-label", "Chain: 12.987 mm");
  await expect.poll(() => stored(page, "chain-ordered")).toBeNull();
  await other.evaluate(() => localStorage.setItem("splinelink-desktop:phone-chain", ""));
  await expect(cell(page, "chain")).toHaveAttribute("aria-label", "Chain: 13 mm · not calibrated");
});

test("chains stored before a card's link gave the pin diameter (h=, half of it) are dropped, and not in the pairing code", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./print/");
  await page.evaluate(() => {
    localStorage.setItem("splinelink-desktop:phone-chain", "1;base=snap;p=12.987;h=4.39;k=k");
    localStorage.setItem("splinelink-desktop:use-chain", "1;base=snap;p=12.94;h=4.44;k=l");
  });
  await page.goto("./");
  await expect.poll(() => stored(page, "phone-chain")).toBeNull();
  await expect.poll(() => stored(page, "use-chain")).toBeNull();
  await expect(cell(page, "chain")).toHaveAttribute("aria-label", "Chain: Not set");
  await expect(page.locator("[data-pair-link]").first()).toHaveText(/#pair=[A-Za-z0-9_-]{22}$/);
  expect(errors).toEqual([]);
});
