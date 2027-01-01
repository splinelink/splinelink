// The setup's part of a page, on the home page and on /buy/ and /print/: the strip and the settings under it
// (desktop/setup-view.ts draws them), and the boxes their keys use. vite.config.ts pageShell puts them where a page says
// <!--setup--> and <!--boxes-->.

/** After the page's content and before its footer. #dock has no box of its own until the settings open over the page
 * (desktop/dock.ts), so the strip sticks to the window as a child of the body does. */
export const setupPart = (): string => `<div id="dock" class="dock">
  <nav id="strip" class="strip-bar" aria-label="Setup and settings"></nav>
  <div id="columns" class="cols"></div>
</div>`;

/** Last in the page: the question before something that can't be undone (desktop/confirm.ts), and the toast. */
export const setupBoxes = (): string => `<dialog id="confirm" aria-labelledby="confirm-title">
  <form method="dialog" class="dbody">
    <h2 id="confirm-title"></h2>
    <p id="confirm-body"></p>
    <div class="dialog-actions">
      <button class="btn" value="no" autofocus>Cancel</button>
      <button class="btn danger" value="yes" id="confirm-yes"></button>
    </div>
  </form>
</dialog>
<div id="toast" role="status" aria-live="polite"></div>`;
