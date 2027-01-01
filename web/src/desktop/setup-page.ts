// The strip and the settings on /buy/ and /print/, where a person goes to get a chain: the same as on the home page
// (setup-view.ts), from the same store, with the same link to the phone, so a phone can be paired and a curve received
// with no other tab open. Loaded after the page (setup-start.ts), and never on a phone.

import "./setup-page.css";
import { connect, wireLink } from "./link";
import { renderStatus, wirePill } from "./pill";
import { renderSetup, wireSetup } from "./setup-view";
import { loadPresets, onRefresh, page, refresh } from "./state";

export async function start(): Promise<void> {
  onRefresh(() => {
    renderStatus();
    renderSetup();
  });
  await connect();
  refresh();
  wireSetup();
  wirePill();
  wireLink();
  void loadPresets().then(refresh, () => {});
  setInterval(() => {
    if (page.linkStatus.state === "waiting") renderStatus();
  }, 1000);
}

export { refresh };
