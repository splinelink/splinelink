// The moving picture of the snap on /print/ (#snap): links go on one after another (motion.ts) until a click on the
// picture, or on its button, puts the end pin on. Until it can run, and for good with reduced motion or without
// WebGL 2, the page's two renders stand there instead, beside the same steps.

import { snapDrawer, type PartsFile } from "./draw";
import { advance, finish, picture, pinsOf, START, type State } from "./motion";

const PARTS = new URL("./parts.json", import.meta.url).href;

/** Run it in `root` once it comes near the screen. `steps`: the list whose items light up in turn. */
export function startSnap(root: HTMLElement, steps: HTMLElement): void {
  const canvas = root.querySelector("canvas")!, button = root.querySelector("button")!, said = root.querySelector("output")!;
  let draw: ReturnType<typeof snapDrawer> = null, loading = false, seen = false, s: State = START, frame = 0, last = 0, step = -1;

  const show = () => {
    const p = picture(s, draw!.reach());
    draw!.draw(p);
    if (p.step === step) return;
    step = p.step;
    [...steps.children].forEach((li, i) => li.classList.toggle("on", i === step));
  };
  const tick = (now: number) => {
    const was = s.phase;
    s = advance(s, last ? Math.min(now - last, 100) / 1000 : 0);
    last = now;
    show();
    if (s.phase === "done" && was !== "done") {
      button.textContent = "Start again";
      button.disabled = false;
      said.textContent = `This chain has ${pinsOf(s)} pins.`;
    }
    run();
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (draw && seen && s.phase !== "done") frame = requestAnimationFrame(tick);
    else last = 0;
  };
  const load = async () => {
    loading = true;
    const r = await fetch(PARTS);
    if (!r.ok) throw new Error(`parts.json: HTTP ${r.status}`);
    draw = snapDrawer(canvas, (await r.json()) as PartsFile);
    if (!draw) return;
    root.classList.add("moving");
    steps.classList.add("moving");
    show();
    run();
  };
  /** Back to the renders. */
  const stop = () => {
    draw = null;
    cancelAnimationFrame(frame);
    root.classList.remove("moving");
    steps.classList.remove("moving");
  };

  // The button is in the picture, so its click gets here too.
  root.addEventListener("click", () => {
    if (!draw || button.disabled) return;
    if (s.phase === "done") {
      s = START;
      button.textContent = "Add the end pin";
      said.textContent = "";
    } else {
      s = finish(s);
      button.disabled = true;
    }
    run();
  });
  canvas.addEventListener("webglcontextlost", stop);
  new ResizeObserver(() => draw && show()).observe(canvas);
  new IntersectionObserver((e) => {
    seen = e[e.length - 1]!.isIntersecting;
    if (seen && !loading) void load().catch((err: Error) => console.warn(err.message));
    run();
  }, { rootMargin: "200px" }).observe(root);
}
