// What the pages' <head>s say to a search engine, and to a messenger or a forum that shows a link to them. Each page
// writes its own og:title, og:description and og:url; from the last, the build (vite.config.ts) adds what is the same
// on all of them: the canonical address and the picture. A page without an og:url gets neither: the old addresses, the
// phone's wizard, the 404 page and the spikes, none of which is to be found or passed on.
//
// The phone page gives the home page's address and words: a phone that opens splinelink.com is sent there
// (public/to-phone.js), so its address is the one a phone passes on, often to somebody at a computer.
//
// public/sitemap.xml lists the canonical addresses (share.test.ts checks that it does).

import type { HtmlTagDescriptor } from "vite";

export const SITE = "https://splinelink.com/";

/** The picture (npm run link-preview, scripts/link-preview.ts), in public/. */
export const PREVIEW = {
  file: "link-preview.png", width: 1200, height: 630,
  alt: "A drawing of a ukulele with the splinelink chain along its edge. Under it is the measured spline. The words say: A ruler for curves.",
} as const;

/** The tags a page gets, from its own HTML. */
export function shareTags(html: string): HtmlTagDescriptor[] {
  const url = html.match(/<meta property="og:url" content="([^"]+)">/)?.[1];
  if (!url) return [];
  const og = (property: string, content: string | number): HtmlTagDescriptor => ({ tag: "meta", attrs: { property: `og:${property}`, content: String(content) }, injectTo: "head" });
  return [
    { tag: "link", attrs: { rel: "canonical", href: url }, injectTo: "head" },
    og("image", SITE + PREVIEW.file), og("image:width", PREVIEW.width), og("image:height", PREVIEW.height), og("image:alt", PREVIEW.alt),
    // X and the messengers that read its tags: the picture large, above the words, which they take from the og: ones.
    { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" }, injectTo: "head" },
  ];
}
