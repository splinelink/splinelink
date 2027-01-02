// The desktop page: pair a phone by its QR code, receive its curves, show
// them, copy their points for Fusion and save their files. A photo dropped on
// the page (or, in desktop-only mode, picked with its button) is measured here
// instead (D9), by here.ts, which is loaded only then: it brings the measuring engine.
//
// With ?fusion in its address it is the page inside the splinelink add-in's
// palette in Fusion (fusion.ts; docs/fusion-palette.md): one narrow column, its
// own pairing, no clipboard, downloads or measuring here, and each curve that
// arrives goes into the sketch being edited (or waits for Insert).
//
// The page's state is state.ts; each view is drawn from it with lit-html (side-view, list-view, curve-view,
// setup-view, fusion-ui), which escapes what it draws (curves come from the paired phone, which may run another build) and
// changes only what changed. This file starts the page, draws it (draw, after every change: refresh()), measures
// a photo here, and takes the page-wide events: a photo dropped or picked, and the keys.

import { relayOverride, warnOtherRelay } from "../relay/config";
import { $ } from "../ui/dom";
import { copyPoints, nothingSelected, wireClipboard } from "./clipboard";
import { undo } from "./curve-edits";
import { renderMain } from "./curve-view";
import { renderFusionBar, wireFusion } from "./fusion-ui";
import type { DraftHost } from "./here";
import { connect, wireLink } from "./link";
import { flashTile, renderList } from "./list-view";
import {
  DESKTOP_ONLY_KEY, FUSION, SITE_ROOT, current, desktopOnly, edits, ids, loadPresets, onRefresh, page, persistent, refresh, relaySetting, relayUrl,
  selection, store, toast,
} from "./state";
import { renderSetup, scrollToTool, wireSetup } from "./setup-view";
import { leave as leaveTry, wireTry } from "./try";
import { renderStatus, wirePill } from "./pill";
import { renderChainMark, renderPairing, renderTestCard } from "./side-view";
import { isPhoto } from "./upload";
import { droppedText } from "./wording";

/** here.ts and what it imports (the core client, the editor): loaded on the first photo. */
const here = () => import("./here");
// For the end-to-end tests and a look from the console: desktop.engine() loads
// the measuring code (here.ts, and the engine worker when asked to load or measure)
// and returns its engine; desktop.timings() each measurement's time.
Object.assign(window, {
  desktop: {
    engine: async () => (await here()).engine(SITE_ROOT),
    timings: async () => (await here()).timings,
  },
});

/** The whole page from its state. Synchronous; each view changes only what changed. */
function draw(): void {
  renderStatus();
  renderList();
  renderPairing();
  renderMain();
  renderFusionBar();
  renderSetup();
  // One main action at a time: on a first visit the upload area has the key (upload.ts).
  $("pick-label").hidden = !desktopOnly() || document.body.classList.contains("first-visit");
  void renderChainMark();               // the newest curve's chain
}
onRefresh(draw);

$("storage-note").hidden = persistent;
$("relay-note").hidden = relayUrl !== null;
if (relayOverride(relaySetting)?.warn) warnOtherRelay(relayUrl!);
// In the Fusion palette's footer, in place of the links (style.css): on the website the relay is in the Phone column.
$("relay-name").hidden = !FUSION;
$("relay-name").textContent = relayUrl ? `relay ${new URL(relayUrl).host}` : "no relay";

wireFusion();
await connect();
wireTry();
selection.keepIn(ids());
draw();
wireSetup();
wirePill();
wireLink();
wireClipboard();
void loadPresets().then(() => { refresh(); renderTestCard(); }, () => {});
if (!FUSION) new ResizeObserver(() => void renderChainMark()).observe($("chain-mark"));
// The retry countdown.
setInterval(() => {
  if (page.linkStatus.state === "waiting") renderStatus();
}, 1000);

// ---- measuring here (D9) ---------------------------------------------------

/** Measure a photo on this computer. One at a time: a new photo replaces one not yet added. Outside desktop-only mode
 * it turns the mode on. */
async function measureHere(files: File[]): Promise<void> {
  const file = files[0];
  if (!file) return;
  let mod: typeof import("./here");
  try {
    mod = await here();
  } catch (e) {
    toast(`The measuring code couldn't be loaded. ${(e as Error).message}`);
    return;
  }
  const said: string[] = [];                // one toast for all of it: a second would replace the first
  if (files.length > 1) said.push(`Only one photo can be measured at a time. Measuring ${file.name}.`);
  else if (page.draft) said.push(`${page.draft.name} wasn't added. Measuring ${file.name} instead.`);
  page.draft?.close();
  said.push(leaveTry());
  const turnedOn = !desktopOnly() && store.set(DESKTOP_ONLY_KEY, "1");
  if (turnedOn) said.push("Desktop-only mode is now on. To turn the mode off, open Advanced in the Phone column.");
  page.draft = mod.openDraft(file, draftHost);
  page.showingDraft = true;
  refresh();
  const words = said.filter(Boolean).join(" ");
  if (words) toast(words, turnedOn ? 10000 : undefined);
  scrollToTool();                           // dropped on the settings, below: it is measured up here
}

const draftHost: DraftHost = {
  siteRoot: SITE_ROOT,
  store,
  toast: (m) => toast(m),
  add(curve) {
    page.draft = null;
    page.showingDraft = false;
    const { stored, dropped } = page.inbox.addLocal(curve);
    selection.pick(curve.id, Date.now());
    flashTile(curve.id);
    refresh();
    toast(!stored ? `The browser's storage for this site is full, so ${curve.photo} couldn't be saved. The spline is in the list only until this page is closed.`
      : [`Added ${curve.photo}.`, droppedText(dropped)].filter(Boolean).join(" "), stored && !dropped.length ? undefined : 10000);
  },
  discard() {
    page.draft = null;
    page.showingDraft = false;
    selection.keepIn(ids());
    refresh();
  },
  changed: () => renderList(),
  chainChanged: () => void renderChainMark(),
};

$<HTMLInputElement>("pick").addEventListener("change", (ev) => {
  const input = ev.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = "";                         // the same photo can be picked again
  void measureHere(files);
});

// A photo dragged anywhere onto the page is measured here. Only drags that
// carry files count, and the browser must not open the photo in the tab.
let dragDepth = 0;
const carriesFiles = (ev: DragEvent) => !!ev.dataTransfer && [...ev.dataTransfer.types].includes("Files");
document.addEventListener("dragenter", (ev) => {
  if (!carriesFiles(ev) || FUSION) return;
  ev.preventDefault();
  dragDepth++;
  $("drop-hint").hidden = false;
});
document.addEventListener("dragover", (ev) => {
  if (!carriesFiles(ev)) return;
  ev.preventDefault();
  ev.dataTransfer!.dropEffect = FUSION ? "none" : "copy";
});
document.addEventListener("dragleave", (ev) => {
  if (!carriesFiles(ev) || FUSION) return;
  if (--dragDepth <= 0) {
    dragDepth = 0;
    $("drop-hint").hidden = true;
  }
});
document.addEventListener("drop", (ev) => {
  if (!carriesFiles(ev)) return;
  ev.preventDefault();
  dragDepth = 0;
  $("drop-hint").hidden = true;
  if (FUSION) toast("To measure a photo, use the phone or the splinelink website on this computer.");
  else dropped([...ev.dataTransfer!.files]);
});

/** Files dropped on the page: the photos among them. In desktop-only mode a file that isn't one is tried too, and the
 * engine says what is wrong with it; outside the mode it is no reason to turn the mode on. */
function dropped(files: File[]): void {
  const photos = files.filter(isPhoto);
  if (photos.length || desktopOnly()) void measureHere(photos.length ? photos : files);
  else toast(`${files.length === 1 ? `${files[0]!.name} isn't a photo.` : "None of the dropped files is a photo."} To measure a curve on this computer, drop a photo of the chain.`, 6000);
}
window.addEventListener("resize", () => page.draft?.refit());

// Ctrl+C (⌘C) with nothing selected in the page copies the curve's points; Ctrl+Z (⌘Z) undoes on the curve on
// show. Neither in Fusion, where Ctrl+Z undoes in the sketch.
document.addEventListener("keydown", (ev) => {
  if (FUSION || !(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.shiftKey || !nothingSelected()) return;
  const c = current();
  if (!c) return;
  const key = ev.key.toLowerCase();
  if (key === "c") {
    ev.preventDefault();
    void copyPoints();
  } else if (key === "z" && edits.canUndo(c.id)) {
    ev.preventDefault();
    undo();
  }
});
