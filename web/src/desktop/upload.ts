// Desktop-only mode's first visit (D9), in the opening's place: what to do with the chain, and where the photo goes.
// And what counts as a photo among the files dropped on the page, which turn the mode on (main.ts).

import { $ } from "../ui/dom";
import { html, type TemplateResult } from "../ui/html";

export function uploadView(): TemplateResult {
  return html`<div class="upload">
    <div><h2>Measure a photo on this computer</h2>
      <ol><li>Wrap the chain along the edge you want to measure.</li>
        <li>Lift the chain off and lay it flat on a plain surface.</li>
        <li>Photograph the whole chain at a slight angle.</li>
        <li>Bring the photo to this computer and drop it on this page.</li></ol></div>
    <div class="drop"><p>Drop the photo here</p>
      <button type="button" class="btn cap" data-act="pick-photo" @click=${() => $("pick").click()}>Choose a photo…</button></div>
    <p class="quiet">This page is in desktop-only mode. To measure with your phone instead, turn the mode off under <b>Advanced</b> in the <b>Phone</b> column.</p>
  </div>`;
}

/** An image by its type, or a HEIC by its name: browsers often give those no type. */
export const isPhoto = (f: { name: string; type: string }): boolean => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name);
