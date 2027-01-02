import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { movedTo } from "./moved";
import { pageFooter, pageHeader, phoneLinks } from "./shell";

const read = (at: string) => readFileSync(new URL(at, import.meta.url), "utf8");
/** The links in some HTML, as [address, words]. */
const links = (html: string) => [...html.matchAll(/<a\s[^>]*?href="([^"]+)"[^>]*>(.*?)<\/a>/gs)].map((m) => [m[1]!, m[2]!.replace(/<[^>]+>/g, "")]);

describe("the pages' header and footer", () => {
  it("name the page on show and link the others", () => {
    expect(links(pageHeader("print"))).toEqual([["../", "spline·link"], ["../", "Splines"], ["./", "Print"], ["../buy/", "Buy"]]);
    expect(pageHeader("print")).toContain('<a data-t="Print" href="./" aria-current="page">Print</a>');
    // The way back to the splines is marked on every page but theirs.
    for (const page of ["print", "buy", "faq"] as const) expect(pageHeader(page)).toContain('<a class="back" data-t="Splines" href="../">Splines</a>');
    expect(pageHeader("home")).not.toContain("back");
    expect(links(pageFooter("privacy", "b")).map((l) => l[0])).toEqual(["../print/", "../buy/", "../about/", "../faq/", "./", "../support/",
      "https://github.com/splinelink/splinelink"]);
    expect(links(pageHeader("home"))).toEqual([["./", "Splines"], ["print/", "Print"], ["buy/", "Buy"]]);
    expect(pageHeader("home")).toContain('<a data-t="Splines" href="./" aria-current="page">Splines</a>');
    expect(links(pageFooter("home", "b")).map((l) => l[0])).toEqual(["print/", "buy/", "about/", "faq/", "privacy/", "support/",
      "https://github.com/splinelink/splinelink"]);
    expect(links(pageHeader("phone/calibrate"))).toEqual([["../", "spline·link"]]);
    expect(links(pageFooter("phone/calibrate", "b"))).toEqual([]);
  });

  it("have the link's state on the home page, and hidden on /buy/ and /print/; the photo key on the home page alone", () => {
    const has = (html: string, id: string) => html.match(new RegExp(`<[a-z]+[^>]* id="${id}"[^>]*>`))?.[0];
    expect(has(pageHeader("home"), "link-state")).not.toContain("hidden");
    for (const page of ["buy", "print"] as const) for (const id of ["link-state", "retry"]) expect(has(pageHeader(page), id), `${page} ${id}`).toContain(" hidden>");
    for (const page of ["about", "faq", "phone/calibrate"] as const) expect(has(pageHeader(page), "link-state"), page).toBeUndefined();
    expect(has(pageHeader("home"), "pick-label")).toBeDefined();
    expect(has(pageHeader("print"), "pick-label")).toBeUndefined();
  });

  it("give the phone page the footer's links", () => {
    expect(links(phoneLinks())).toEqual(links(pageFooter("faq", "")).map(([at, words]) => [at === "./" ? "../faq/" : at, words]));
  });

  it("are the same on the 404 page, which can't be built from them, with absolute addresses", () => {
    const page = read("../../public/404.html"), root = (at: string) => at.replace(/^\.\.\//, "/");
    const [top, foot] = [page.match(/<header.*?<\/header>/s)![0], page.match(/<footer.*?<\/footer>/s)![0]];
    const other = (html: string) => links(html).map(([at, words]) => [root(at!), words]);
    expect(links(top)).toEqual(other(pageHeader("privacy")));
    expect(top).toContain('class="back"');
    expect(links(foot)).toEqual(other(pageFooter("privacy", "")).map(([at, words]) => [at === "./" ? "/privacy/" : at, words]));
    expect(page).not.toMatch(/(href|src)="(?!\/|#|https:|mailto:)/);
  });

  it("are in the colours of tokens.css on the 404 page too", () => {
    const tokens = read("../styles/tokens.css").split("prefers-color-scheme: dark"), page = read("../../public/404.css").split("prefers-color-scheme: dark");
    for (const i of [0, 1]) {
      for (const [, name, value] of page[i]!.matchAll(/(--[a-z0-9-]+): (#[0-9a-f]{6});/g)) expect(tokens[i], name).toContain(`${name}: ${value};`);
    }
  });
});

describe("an address that has moved", () => {
  it("goes on with the query, and its #… part where the new one has none", () => {
    expect(movedTo("../", "https://splinelink.com/start/")).toBe("https://splinelink.com/");
    expect(movedTo("../", "https://splinelink.com/start/?relay=ws://x#a")).toBe("https://splinelink.com/?relay=ws://x#a");
    expect(movedTo("../print/#calibrate", "https://splinelink.com/calibrate/?relay=x#a")).toBe("https://splinelink.com/print/?relay=x#calibrate");
  });
});
