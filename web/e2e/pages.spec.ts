// The small pages beside the tool: /print/ (how many pins, the files, the guide and the calibration wizard, its pairing code and
// its card), /phone/calibrate/ (the wizard on a phone), /buy/ (the checkout's button, off when the build has none), /about/ (the opening
// and its demo), /faq/, /privacy/ and /support/;
// the header and footer they share; the addresses that lead on (/start/, /calibrate/, and / on a phone); and the desktop
// page's links to them (never in Fusion).
//
//   npm run e2e -- pages      (after npm run assets)
//
// Screenshots: test-results/pages/.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { devices, expect, test } from "@playwright/test";

const SHOTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../test-results/pages");

test("/print/: the print file and the license; the wizard on the page", async ({ page, request }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("./print/");
  await expect(page.locator('[data-size="plate"]')).toHaveText(/^ · \d+ KB$/);
  for (const name of ["Download the print file", "full license"]) {
    const href = await page.getByRole("link", { name }).getAttribute("href");
    expect((await request.get(new URL(href!, page.url()).href)).status(), name).toBe(200);
  }
  await expect(page.getByRole("link", { name: "Download the print file" })).toHaveAttribute("href", /_13_pins\.3mf$/);
  expect((await (await request.get("./models/LICENSE.txt")).text())).toContain("CC BY-NC-SA 4.0");
  // Every picture is there.
  for (const img of await page.locator("main img").all()) {
    expect(await img.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth)), (await img.getAttribute("src"))!).toBeGreaterThan(0);
  }
  await expect(page.locator("section.wizard")).toHaveAttribute("data-step", "1");
  await expect(page.locator("#calibrate-phone")).toBeHidden();
  await page.screenshot({ path: path.join(SHOTS, "print.png"), fullPage: true });
});

test("/print/: 13 pins as one file; any other count its length, and each part's own file", async ({ page, request }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("./print/");
  const pins = page.locator("#pins"), more = page.locator(".size").getByRole("button", { name: "One pin more" }), fewer = page.locator(".size").getByRole("button", { name: "One pin fewer" });
  const plate = page.getByRole("link", { name: "Download the print file" }), own = page.locator("#own");
  const counts = async () => (await page.locator(".parts [data-count]").allTextContents()).join(" ");
  await expect(page.locator('[data-size="plate"]')).toHaveText(/KB$/);
  await expect(pins).toHaveValue("13");
  await expect(page.locator("#length")).toHaveText("16.5 cm");
  await expect(plate).toBeVisible();
  await expect(own).toBeHidden();
  expect(await counts()).toBe("1× 11× 1×");
  // One more: a pitch longer, one link more, the parts in place of the 13-pin file.
  await more.click();
  await expect(pins).toHaveValue("14");
  await expect(page.locator("#length")).toHaveText("17.8 cm");
  await expect(plate).toBeHidden();
  await expect(own).toBeVisible();
  expect(await counts()).toBe("1× 12× 1×");
  // Typed, as it is typed.
  await pins.fill("20");
  await expect(page.locator("#length")).toHaveText("25.6 cm");
  await expect(own.locator("[data-count]")).toHaveText(["1×", "18×", "1×"]);
  await page.screenshot({ path: path.join(SHOTS, "print-20.png") });
  // What is in each file: tests/test_step_parts.py.
  for (const [name, part] of [["Download the start link", "start_link"], ["Download the link", "link"], ["Download the end pin", "end_pin"]] as const) {
    const href = await page.getByRole("link", { name }).getAttribute("href");
    expect(href, name).toMatch(new RegExp(`2027_${part}\\.3mf$`));
    expect((await (await request.get(new URL(href!, page.url()).href)).body()).subarray(0, 2).toString(), name).toBe("PK");
  }
  // Out of range: the nearest count, and no key beyond it. Not a number: the count as it was.
  await pins.fill("500");
  await expect(page.locator("#length")).toHaveText("25.6 cm");
  await pins.blur();
  await expect(pins).toHaveValue("100");
  await expect(more).toBeDisabled();
  await pins.fill("");
  await pins.blur();
  await expect(pins).toHaveValue("100");
  await pins.fill("2");
  await pins.blur();
  await expect(pins).toHaveValue("7");
  await expect(fewer).toBeDisabled();
  await expect(page.locator("#extra")).toBeHidden();         // the 13-pin file has more than it takes
  await pins.fill("13");
  await expect(plate).toBeVisible();
  await expect(own).toBeHidden();
});

test("/print/, Assemble chain: links go on until a click, the end pin finishes the chain, and it starts again", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("./print/");
  const snap = page.locator("#snap"), steps = page.locator("#snap-steps li"), button = snap.getByRole("button");
  await expect(snap.locator("canvas")).toBeHidden();
  await snap.scrollIntoViewIfNeeded();
  await expect(snap.locator("canvas")).toBeVisible();
  await expect(steps.nth(1)).toHaveClass("on", { timeout: 20_000 });
  await page.screenshot({ path: path.join(SHOTS, "print-snap.png") });
  // Anywhere on the picture.
  await snap.click({ position: { x: 40, y: 40 } });
  await expect(button).toBeHidden();
  await expect(snap.locator("output")).toHaveText(/^This chain has \d+ pins\.$/, { timeout: 30_000 });
  await expect(steps.nth(3)).toHaveClass("on");
  await page.screenshot({ path: path.join(SHOTS, "print-snap-done.png") });
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(snap.locator("output")).toBeEmpty();
  await expect(snap.getByRole("button", { name: "Add the end pin" })).toBeVisible();
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("/print/, Assemble chain: the two pictures, and nothing moves", async ({ page }) => {
    await page.goto("./print/");
    await page.locator("#snap").scrollIntoViewIfNeeded();
    for (const img of await page.locator("#snap img").all()) await expect(img).toBeVisible();
    await expect(page.locator("#snap canvas")).toBeHidden();
    await expect(page.locator("#snap button")).toBeHidden();
  });
});

test("the wizard on /print/: one reading a step, the pitch as it is typed, a miscount said, and a code that pairs and sends the chain", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("./print/#calibrate");
  const wiz = page.locator("section.wizard");
  const next = wiz.locator('[data-act="next"]'), field = wiz.locator("[data-field]"), pitch = wiz.locator("[data-pitch]");
  await expect(wiz).toHaveAttribute("data-step", "1");
  await expect(page.locator("#calibrate")).toBeInViewport();
  await expect(page.locator(".bar .on")).toHaveText("Outside");
  await expect(wiz.locator("[data-count]")).toHaveText("10");
  await expect(wiz.locator('[data-act="back"], [data-act="skip"]')).toHaveCount(0);
  // Every step can be looked at before anything is typed; the outside span is asked for only at the end.
  for (const [tab, step] of [["widths", "3"], ["inside", "2"]] as const) {
    await page.locator(`[data-tab="${tab}"]`).click();
    await expect(wiz).toHaveAttribute("data-step", step);
  }
  await next.click();
  await next.click();
  await expect(wiz).toHaveAttribute("data-step", "1");
  await expect(wiz.locator('[role="alert"]')).toContainText("Enter the outside span in millimeters");
  await field.fill("125.16");
  await expect(pitch).toHaveText("12.93 mm");
  await expect(wiz.locator("svg.jaws [data-reading]")).toHaveAttribute("data-reading", "125.16");   // on the calipers' own display
  // Eleven rims counted: a smaller chain, or a miscount, and the count that fits is said.
  await wiz.locator('[data-rims="more"]').click();
  await expect(wiz.locator("[data-count]")).toHaveText("11");
  await expect(wiz.locator(".gauge")).toHaveClass(/bad/);
  await expect(wiz.locator(".scale-note")).toHaveText("This chain is 90% of the model's size. If you didn't scale the print, count the rims again, because 10 rims would fit this reading.");
  await page.screenshot({ path: path.join(SHOTS, "calibrate-scale.png") });
  // The inside span shows that the rims are the design's size: the count is wrong.
  await next.click();
  await field.fill("107.74");
  await next.click();
  await expect(wiz).toHaveAttribute("data-step", "1");
  await expect(wiz.locator('[role="alert"]')).toContainText("Count the rims again, because 10 rims would fit these readings.");
  await expect(wiz.locator(".field")).toHaveClass(/bad/);
  await wiz.locator('[data-rims="fewer"]').click();
  await expect(wiz.locator(".scale-note")).toBeEmpty();
  await page.screenshot({ path: path.join(SHOTS, "calibrate-1.png") });
  await field.press("Enter");
  await expect(wiz).toHaveAttribute("data-step", "2");
  await expect(field).toBeFocused();
  await field.fill("107.74");
  await expect(pitch).toHaveText("12.94 mm");
  await next.click();
  await expect(wiz).toHaveAttribute("data-step", "3");
  await field.fill("8.84\n8.86\n8.88\n8.89\n8.90\n8.91\n8.93\n8.90");
  await page.screenshot({ path: path.join(SHOTS, "calibrate-3.png") });
  await next.click();
  const result = page.locator("section.wizard[data-result]");
  await expect(result.locator("[data-result-pitch]")).toHaveText("12.94 mm");
  await expect(result.locator("h2")).toHaveText("Scan this code with your phone");
  await expect(result.locator("h2")).toBeFocused();
  await expect(result).toContainText("8.89 mm");
  await expect(result.locator("svg.qr")).toBeVisible();
  // The code pairs with this computer's tool page and carries the chain as use=, not chain=; its address isn't shown.
  await expect(result.locator("[data-pair-link]")).toBeHidden();
  const pair = await result.locator("[data-pair-link]").textContent();
  expect(pair).toMatch(/\/phone\/#pair=[A-Za-z0-9_-]{22}&use=1;base=snap;p=12\.94;d=8\.89;n=13;k=.$/);
  const stored = await page.evaluate(() => [localStorage.getItem("splinelink-desktop:use-chain"),
    localStorage.getItem("splinelink-desktop:pairing")]);
  expect(stored[0]).toMatch(/^1;base=snap;p=12\.94;d=8\.89;n=13;k=.$/);
  expect(pair).toContain(`#pair=${stored[1]}&`);
  // The way on, to the tool page.
  await expect(result.locator('a[data-act="done"]')).toHaveText("Open Splines");
  // Another count picked at the top of the page: the wizard has it, and the code and the card carry it, at once.
  const pins = page.locator("#w-pins");
  await expect(pins).toHaveValue("13");
  await expect(page.locator("#print-card")).toContainText("Snap-fit chain, 13 pins");
  await page.locator("#pins").fill("20");
  await expect(pins).toHaveValue("20");
  await expect(result.locator("[data-pair-link]")).toHaveText(/&use=1;base=snap;p=12\.94;d=8\.89;n=20;k=.$/);
  await expect(page.locator("#print-card")).toContainText("Snap-fit chain, 20 pins");
  // Or in the wizard, whose count is the page's: it stays where it is on the screen as the parts above it change.
  const top = async () => Math.round((await pins.boundingBox())!.y);
  await pins.scrollIntoViewIfNeeded();
  const before = await top();
  await pins.fill("13");
  await expect(result.locator("[data-pair-link]")).toHaveText(pair!);
  await expect(page.locator("#pins")).toHaveValue("13");
  await expect(page.locator("#plate")).toBeVisible();
  expect(await top()).toBe(before);
  await page.locator('[data-pins="more"]').click();
  await expect(result.locator("[data-pair-link]")).toHaveText(/;n=14;k=.$/);
  await expect(page.locator("#own")).toBeVisible();
  expect(await top()).toBe(before);
  // Not a count in range: the nearest one, on leaving the field.
  await pins.fill("3");
  await expect(result.locator("[data-pair-link]")).toHaveText(/;n=14;k=.$/);
  await pins.blur();
  await expect(pins).toHaveValue("7");
  await expect(page.locator('[data-pins="fewer"]')).toBeDisabled();
  await pins.fill("13");
  await expect(result.locator("[data-pair-link]")).toHaveText(pair!);
  await page.screenshot({ path: path.join(SHOTS, "calibrate-result.png") });
  // Print a card: the chain card's own code, never the pairing, alone on the paper; the guide prints as itself again after.
  await expect(page.locator("#print-card svg.qr")).toHaveCount(1);
  await expect(page.locator("#print-card")).toContainText("pitch 12.94 mm");
  await page.evaluate(() => { window.print = () => document.body.setAttribute("data-printed", document.body.className); });
  await page.locator('[data-act="print"]').click();
  await expect(page.locator("body")).toHaveAttribute("data-printed", "card-only");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#print-card")).toBeVisible();
  await expect(page.locator("main")).toBeHidden();
  await page.screenshot({ path: path.join(SHOTS, "calibrate-card.png") });
  await page.evaluate(() => dispatchEvent(new Event("afterprint")));
  await expect(page.locator("#print-card")).toBeHidden();
  await expect(page.locator("main")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  // Email the card: the card's own link, never the pairing; and the same link copied, for email in a browser.
  const mail = new URL((await result.locator('[data-act="email"]').getAttribute("href"))!);
  const cardLink = mail.searchParams.get("body")!.split("\r\n")[1]!;
  expect(mail.pathname).toBe("");
  expect(cardLink).toMatch(/^https:\/\/splinelink\.com\/phone\/#cal=1;base=snap;p=12\.94;d=8\.89;n=13;k=.$/);
  expect(mail.href).not.toContain("pair");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await result.locator('[data-act="copy-card"]').click();
  await expect(result.locator('[data-act="copy-card"]')).toHaveText("Link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(cardLink);
  await expect(result.locator('[data-act="copy-card"]')).toHaveText("Copy the card's link");
  // Back to the steps, then Skip clears each step's field: the outside span alone still makes a chain.
  await result.locator('[data-act="back"]').click();
  await expect(wiz).toHaveAttribute("data-step", "3");
  await wiz.locator('[data-act="back"]').click();
  await wiz.locator('[data-act="skip"]').click();
  await expect(wiz).toHaveAttribute("data-step", "3");
  await wiz.locator('[data-act="skip"]').click();
  await expect(result.locator("[data-result-pitch]")).toHaveText("12.93 mm");
});

test.describe("on a phone", () => {
  const { defaultBrowserType: _, ...pixel } = devices["Pixel 7"];
  test.use(pixel);
  test("/print/ leads to the phone's own wizard, which makes the chain the phone's own: Calibrated", async ({ page }) => {
    await page.goto("./print/");
    await expect(page.locator("#wizard")).toBeHidden();
    await page.getByRole("link", { name: "Calibrate the chain on this phone" }).tap();
    await expect(page).toHaveURL(/\/phone\/calibrate\/$/);
    const wiz = page.locator("section.wizard"), next = wiz.locator('[data-act="next"]'), field = wiz.locator("[data-field]");
    await expect(field).toHaveAttribute("inputmode", "decimal");
    await field.fill("125.25");
    await next.tap();
    await wiz.locator('[data-act="skip"]').tap();
    await wiz.locator('[data-act="skip"]').tap();
    const result = page.locator("section.wizard[data-result]");
    await expect(result.locator("[data-result-pitch]")).toHaveText("12.94 mm");
    await expect(result.locator("h2")).toHaveText("Saved on this phone");
    await page.screenshot({ path: path.join(SHOTS, "calibrate-phone.png"), fullPage: true });
    const mail = new URL((await result.locator('[data-act="email"]').getAttribute("href"))!);
    // Done, the way back, is as wide as the screen allows.
    const done = result.getByRole("link", { name: "Done" });
    expect((await done.boundingBox())!.width).toBeGreaterThan(300);
    await done.tap();
    await expect(page).toHaveURL(/\/phone\/$/);
    const chain = page.locator('#setup [data-row="chain"]');
    await expect(chain).toHaveClass("done");
    await expect(chain.locator(".tx")).toHaveText("Calibrated · pitch 12.94 mm");
    // The emailed link brings the chain back to a phone whose browser has cleared it.
    await page.evaluate(() => localStorage.clear());
    await page.goto("about:blank");
    await page.goto(`./phone/${new URL(mail.searchParams.get("body")!.split("\r\n")[1]!).hash}`);
    await expect(chain).toHaveClass("done");
    await expect(chain.locator(".tx")).toContainText("pitch 12.94 mm");
  });

  test("a longer chain: the count picked on /print/ is the wizard's, can be changed in it, and is saved with the chain", async ({ page }) => {
    const wiz = page.locator("section.wizard"), pins = page.locator("#w-pins");
    const calibrateChain = async () => {
      await wiz.locator("[data-field]").fill("125.25");
      await wiz.locator('[data-act="next"]').tap();
      await wiz.locator('[data-act="skip"]').tap();
      await wiz.locator('[data-act="skip"]').tap();
      await expect(page.locator("[data-result] h2")).toHaveText("Saved on this phone");
    };
    const saved = () => page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("splinelink-phone:phone-settings")!);
      return [s.pins, s.chains.map((c: { n_pins?: number }) => c.n_pins)];
    });
    await page.goto("./print/");
    await page.locator("#pins").fill("15");
    await page.getByRole("link", { name: "Calibrate the chain on this phone" }).tap();
    await expect(page).toHaveURL(/\/phone\/calibrate\/#pins=15$/);
    await expect(pins).toHaveValue("15");
    await page.locator('[data-pins="more"]').tap();
    await calibrateChain();
    await expect(pins).toHaveValue("16");
    expect(await saved()).toEqual([16, [16]]);
    // Changed on the result: the one chain, with that count.
    await page.locator('[data-pins="more"]').tap();
    await expect(pins).toHaveValue("17");
    expect(await saved()).toEqual([17, [17]]);
    await page.screenshot({ path: path.join(SHOTS, "calibrate-phone-pins.png") });
    await page.getByRole("link", { name: "Done" }).tap();
    await expect(page.locator("#s-pins input")).toHaveValue("17");
    // From the phone page the wizard starts at the phone's own count; fewer pins than ten, and fewer rims between the jaws.
    await page.goto("./phone/calibrate/");
    await expect(pins).toHaveValue("17");
    await pins.fill("8");
    await expect(wiz.locator("[data-count]")).toHaveText("8");
    await expect(wiz.locator('[data-rims="more"]')).toBeDisabled();
  });

  test("the count left as it is on /print/: calibrating on the phone keeps the pins set there", async ({ page }) => {
    await page.goto("./phone/");
    await page.getByRole("button", { name: "Continue", exact: true }).tap();
    const pins = page.locator("#s-pins input");
    await pins.fill("20");
    await pins.blur();
    await page.goto("./print/");
    await page.getByRole("link", { name: "Calibrate the chain on this phone" }).tap();
    await expect(page.locator("#w-pins")).toHaveValue("20");
    const wiz = page.locator("section.wizard");
    await wiz.locator("[data-field]").fill("125.25");
    await wiz.locator('[data-act="next"]').tap();
    await wiz.locator('[data-act="skip"]').tap();
    await wiz.locator('[data-act="skip"]').tap();
    await page.getByRole("link", { name: "Done" }).tap();
    await expect(page.locator('#setup [data-row="chain"] .tx')).toHaveText("Calibrated · pitch 12.94 mm");
    await expect(pins).toHaveValue("20");
  });

  test("splinelink.com opens the phone page, with the rest of its address; the Fusion palette doesn't", async ({ page }) => {
    await page.goto("./");
    await expect(page).toHaveURL(/\/phone\/$/);
    await expect(page.locator("#intro")).toBeVisible();
    await page.goto("./?relay=ws%3A%2F%2F127.0.0.1%3A9#x");
    await expect(page).toHaveURL(/\/phone\/\?relay=ws%3A%2F%2F127\.0\.0\.1%3A9#x$/);
    await page.goto("./start/");                                          // an old link: the tool, so the phone page
    await expect(page).toHaveURL(/\/phone\/$/);
    await page.goto("./?fusion");
    await expect(page.locator("body")).toHaveClass(/fusion/);
    expect(new URL(page.url()).search).toBe("?fusion");
  });
});

test("a tablet keeps the computer's page at /", async ({ browser, baseURL }) => {
  const { defaultBrowserType: _, ...ipad } = devices["iPad (gen 7)"];
  const ctx = await browser.newContext({ ...ipad, baseURL: baseURL! });
  const page = await ctx.newPage();
  await page.goto("./");
  await expect(page.locator("#hello")).toBeVisible();
  expect(new URL(page.url()).pathname).not.toContain("phone");
  await ctx.close();
});

test("/buy/: with no checkout in the build, the button is off, and the stock is neither asked for nor shown", async ({ page }) => {
  // With a checkout: src/buy/buy.test.ts.
  let asked = 0;
  await page.route("**/api/stock*", (r) => { asked++; return r.fulfill({ json: 12 }); });
  await page.goto("./buy/");
  const button = page.locator("#buy-button");
  await expect(button).toHaveText("Buy a chain");
  await expect(button).toHaveAttribute("aria-disabled", "true");
  expect(await button.getAttribute("href")).toBeNull();
  await expect(page.locator(".run")).toHaveText(/^\s*Buy a chain\s*The checkout page shows the price and the ship date\.\s*$/);
  await expect(page.locator("#card-code svg.qr")).toBeVisible();
  await expect(page.locator("#stock")).toHaveText("");
  expect(asked).toBe(0);
  await page.screenshot({ path: path.join(SHOTS, "buy.png"), fullPage: true });
});

test("/about/: the opening's demo, for a visitor who is past the first visit", async ({ page }) => {
  await page.goto("./about/");
  await expect(page.locator(".demo svg").first()).toBeVisible();
  await expect(page.locator(".demo .makes")).toHaveText("Ukulele → a stand");
  await page.getByRole("button", { name: "Banister" }).click();
  await expect(page.locator(".demo .makes")).toContainText("Banister");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    // The drawing fills its frame, as on the home page.
    const [pic, svg] = [(await page.locator(".demo .pic").boundingBox())!, (await page.locator(".demo .pic svg").first().boundingBox())!];
    expect(Math.abs(pic.width - svg.width)).toBeLessThan(1);
    await page.screenshot({ path: path.join(SHOTS, `about-${width}.png`), fullPage: true });
  }
});

test("the small pages: their header and footer lead to each other, and nothing loads from elsewhere", async ({ page, baseURL }) => {
  // The privacy page says every page loads only from this site.
  const origin = new URL(baseURL!).origin, elsewhere: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).origin !== origin) elsewhere.push(r.url()); });
  const PAGES = [["print", "Print your own chain"], ["buy", "Buy a calibrated chain"], ["about", "A ruler for curves."], ["faq", "Frequently asked questions"], ["privacy", "Privacy"], ["support", "Support"]] as const;
  for (const [from, title] of PAGES) {
    await page.goto(`./${from}/`, { waitUntil: "networkidle" });
    await expect(page.locator("h1")).toHaveText(title);
    await expect(page.locator("#build")).toContainText("splinelink");
    await expect(page.locator(".top-chain svg")).toBeVisible();
    await expect(page.locator('footer a[aria-current="page"]')).toHaveAttribute("href", "./");
    for (const [to] of PAGES.filter((p) => p[0] !== from)) await expect(page.locator(`footer a[href="../${to}/"]`)).toHaveCount(1);
  }
  // The page the footers' Support leads to, now the last one open: where to write.
  for (const to of ["support", "contact"]) await expect(page.locator(`.lede a[href="mailto:${to}@splinelink.com"]`)).toHaveCount(1);
  await page.locator('footer a[href="../buy/"]').click();
  await expect(page).toHaveURL(/\/buy\/$/);
  await page.getByRole("link", { name: "Splines" }).click();
  await expect(page.locator("#hello")).toBeVisible();
  expect(elsewhere).toEqual([]);
  // The footer's links are full size for a finger.
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto("./print/");
  for (const a of await page.locator("footer a, .top nav a").all()) expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test("one header and one footer: the same words in the same order, height and type on every page, from wide to narrow", async ({ page }) => {
  /** What a person sees of the two: the bar, the name, the chain's drawing, and each link's words, height and type. */
  const bars = () => page.evaluate(() => {
    const box = (at: string) => document.querySelector(at)?.getBoundingClientRect();
    const links = (at: string) => [...document.querySelectorAll(at)].map((a) =>
      [a.textContent, a.getBoundingClientRect().height, getComputedStyle(a).fontSize, getComputedStyle(a).fontFamily]);
    const name = box(".mark")!, chain = box(".top-chain svg");
    return { nav: links(".top nav a"), footer: links(".foot a"), row: box(".top nav")!.top, name: [name.x, name.y, name.width, name.height],
      chain: chain && [chain.x, chain.y, chain.height] };
  });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    let first: Awaited<ReturnType<typeof bars>> | undefined;
    for (const at of ["", "print/", "buy/", "about/", "faq/", "privacy/", "support/"]) {
      await page.goto(`./${at}`);
      if (width === 1280) await expect(page.locator(".top-chain svg")).toBeVisible();       // the home page's: once the presets are in
      await page.evaluate(() => document.fonts.ready);
      const now = await bars();
      if (width === 390) now.chain = undefined;       // not drawn there: one is missing, the others have no size
      first ??= now;
      expect(now, `${at || "/"} at ${width}`).toEqual(first);
      if (width === 1280) expect((await page.locator(".top").boundingBox())!.height, at || "/").toBe(52);       // at 390 px the home page's state goes under the links
      await expect(page.locator(".top nav a[aria-current]")).toHaveCount(["", "print/", "buy/"].includes(at) ? 1 : 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), at || "/").toBeLessThanOrEqual(width);
    }
    expect(first!.nav.map((l) => l[0])).toEqual(["Splines", "Print", "Buy"]);
    expect(first!.footer.map((l) => l[0])).toEqual(["Print your own", "Buy a chain", "About", "FAQ", "Privacy", "Support", "Source"]);
  }
});

test("the FAQ: each question has an address of its own, and every link in it and to it leads somewhere", async ({ page, request }) => {
  await page.goto("./faq/");
  const ids = await page.locator("main h2, main h3").evaluateAll((hs) => hs.map((h) => h.id));
  expect(ids).not.toContain("");
  expect(new Set(ids).size).toBe(ids.length);
  // The site's own links on the page, and the links to its questions from the other pages.
  const hrefs = (at: string) => page.locator(at).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  const to = await hrefs("main a:not([href^='http']):not([href^='mailto:'])");
  for (const from of ["buy", "support"]) {
    await page.goto(`./${from}/`);
    const found = await hrefs("main a[href*='/faq/']");
    expect(found, from).toHaveLength(1);
    to.push(...found);
  }
  for (const at of new Set(to)) {
    const { hash } = new URL(at), res = await request.get(at);
    expect(res.status(), at).toBe(200);
    // #try isn't a place on the home page: it opens the virtual chain (src/desktop/try.ts).
    if (hash && hash !== "#try") expect(await res.text(), at).toContain(`id="${hash.slice(1)}"`);
  }
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./faq/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: path.join(SHOTS, `faq-${width}.png`), fullPage: true });
  }
});

test("the old addresses lead on: /start/ to the tool, /calibrate/ to the wizard on /print/", async ({ page }) => {
  await page.goto("./start/");
  await expect(page.locator("#hello")).toBeVisible();
  expect(new URL(page.url()).pathname).not.toContain("start");
  await page.goto("./calibrate/");
  await expect(page).toHaveURL(/\/print\/#calibrate$/);
  await expect(page.locator("section.wizard")).toBeInViewport();
});

test("the 404 page: a link missing, and two ways on", async ({ page }) => {
  await page.goto("./404.html");
  await expect(page.locator("h1")).toHaveText("Missing link");
  await expect(page.locator(".missing")).toBeVisible();
  await expect(page.locator("main a")).toHaveText(["Open splinelink", "Print a chain"]);
  await page.screenshot({ path: path.join(SHOTS, "404.png") });
});

test("the desktop page's links to the other pages: in its columns and its last line, never in ?fusion", async ({ page }) => {
  await page.goto("./?fusion");
  await expect(page.locator("body")).toHaveClass(/fusion/);
  for (const at of [".top nav", ".foot nav"]) await expect(page.locator(at)).toBeHidden();
  await expect(page.locator("#relay-name")).toBeVisible();
  await expect(page.locator("#link-state")).toBeDisabled();             // words, not a key
  await expect(page.locator("#strip")).toBeHidden();
  await expect(page.locator("#columns")).toBeHidden();
  const chain = page.locator('[data-col="chain"]');
  for (const [name, at] of [["Buy a chain", "buy"], ["Print your own", "print"], ["calibrate it", "print/#calibrate"]] as const) {
    await page.goto("./");
    await chain.getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`/${at.includes("#") ? at : `${at}/`}$`));
  }
  await page.goto("./");
  await expect(page.locator("#relay-name")).toBeHidden();
  await page.locator(".foot").getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
});

test("every page links the logo's icons (brand/, npm run icons), and each is served", async ({ request, baseURL }) => {
  const TYPES: Record<string, RegExp> = { ico: /image\/(x-icon|vnd\.microsoft\.icon)/, svg: /image\/svg\+xml/, png: /image\/png/ };
  for (const at of ["", "phone/", "print/", "calibrate/", "phone/calibrate/", "buy/", "start/", "about/", "faq/", "privacy/", "support/"]) {
    const url = new URL(at, baseURL).href;
    const html = await (await request.get(url)).text();
    const links = [...html.matchAll(/<link rel="(icon|apple-touch-icon)" href="([^"]+)"/g)].map((m): [string, string] => [m[1]!, m[2]!]);
    expect(links.map(([rel]) => rel).sort(), at || "/").toEqual(["apple-touch-icon", "icon", "icon"]);
    for (const [, href] of links) {
      const r = await request.get(new URL(href, url).href);
      expect(r.status(), `${at || "/"} ${href}`).toBe(200);
      expect(r.headers()["content-type"], href).toMatch(TYPES[href.split(".").pop()!]!);
    }
  }
});
