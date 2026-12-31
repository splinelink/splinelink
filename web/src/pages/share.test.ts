import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TITLE } from "../desktop/title";
import { PREVIEW, SITE, shareTags } from "./share";

const read = (at: string) => readFileSync(new URL(`../../${at}`, import.meta.url), "utf8");
/** What a page's <head> says: its title, and its meta tags by name or property. */
function head(at: string) {
  const html = read(at), meta = new Map([...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
  return { html, title: html.match(/<title>(.*?)<\/title>/)![1]!, meta };
}
/** Every page of the site, by its address: the folders with an index.html. */
const PAGES = readdirSync(new URL("../../", import.meta.url), { recursive: true, encoding: "utf8" })
  .map((f) => f.replaceAll("\\", "/")).filter((f) => /^((about|buy|calibrate|faq|phone|phone\/calibrate|print|privacy|start|support)\/)?index\.html$/.test(f));
const shared = PAGES.filter((at) => shareTags(read(at)).length);

describe("a link to a page", () => {
  it("shows words and a picture, on every page that isn't kept from the search engines", () => {
    expect(PAGES).toHaveLength(11);
    for (const at of PAGES) expect(shared.includes(at), at).toBe(!head(at).meta.get("robots")?.includes("noindex"));
    for (const at of shared) {
      const { title, meta } = head(at), of = at === "phone/index.html" ? head("index.html") : { title, meta };
      expect(meta.get("og:title"), at).toBe(of.title);
      expect(meta.get("og:description"), at).toBe(of.meta.get("description"));
      expect(meta.get("og:url"), at).toBe(of.meta.get("og:url"));
    }
  });

  it("goes to the page itself, but from the phone page to the home page", () => {
    for (const at of shared) {
      const url = SITE + (at === "phone/index.html" ? "" : at.replace("index.html", ""));
      expect(shareTags(read(at))[0], at).toEqual({ tag: "link", attrs: { rel: "canonical", href: url }, injectTo: "head" });
    }
  });

  it("has a title of its own", () => {
    const titles = shared.filter((at) => at !== "phone/index.html").map((at) => head(at).title);
    expect(new Set(titles).size).toBe(titles.length);
    // The desktop page's title is set again when a curve arrives (desktop/title.ts).
    expect(TITLE).toBe(head("index.html").title);
  });

  it("has a picture of the size it says", () => {
    const png = readFileSync(new URL(`../../public/${PREVIEW.file}`, import.meta.url));
    expect([png.toString("latin1", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(["PNG", PREVIEW.width, PREVIEW.height]);
    expect(png.length).toBeLessThan(300_000);      // some messengers leave out a heavier one
  });
});

describe("the sitemap", () => {
  it("lists the canonical addresses, and robots.txt names it", () => {
    const listed = [...read("public/sitemap.xml").matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]!);
    expect(listed.sort()).toEqual([...new Set(shared.map((at) => head(at).meta.get("og:url")!))].sort());
    expect(read("public/robots.txt")).toContain(`\nSitemap: ${SITE}sitemap.xml\n`);
  });
});
