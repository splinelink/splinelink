// Every end-to-end test, as two halves at once: the camera's tests, and all the others.
//
//   npm run e2e:split        (from web/, after npm run assets; about half the time of npm run e2e)
//
// It builds the site once (E2E_PREBUILT=1: serves the dist/ there is), then runs Playwright twice, each with
// its own port and its own folder for failures. The rest of test-results/ is shared, so two tests in
// different halves must not write the same file there. It prints only how each half went and the failures;
// all of it is in test-results/split-<half>.log. On fewer than 4 cores the halves run one after the other:
// the camera's tests watch the pace of a live view, and a busy machine would fail them.

import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const RESULTS = join(WEB, "test-results");

// vite-node sets NODE_ENV to development, which would build the pages as in `npm run dev`.
const env = { ...process.env };
delete env.NODE_ENV;

const specs = readdirSync(join(WEB, "e2e")).filter((f) => f.endsWith(".spec.ts"));
const isCamera = (f: string) => f.startsWith("camera");
const halves = [
  { name: "camera", port: 4173, specs: specs.filter(isCamera) },
  { name: "others", port: 4174, specs: specs.filter((f) => !isCamera(f)) },
];

/** Runs one half; true if it passed. */
function run({ name, port, specs }: (typeof halves)[number]): Promise<boolean> {
  const start = Date.now();
  const logFile = join(RESULTS, `split-${name}.log`);
  const log = createWriteStream(logFile);
  const child = spawn("npx", ["playwright", "test", "--trace", "off", "--output", join(RESULTS, `split-${name}`),
    ...specs.map((f) => `e2e/${f}`)],
  { cwd: WEB, env: { ...env, E2E_PREBUILT: "1", E2E_PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => log.end(() => {
      const lines = readFileSync(logFile, "utf8").split("\n");
      // Playwright's list of failures and its totals, which come after the last test's line; all of a run
      // that never got to a test.
      const last = lines.map((l) => /^\s+(✓|✘|-)\s+\d+ /.test(l)).lastIndexOf(true);
      const summary = code === 0 ? lines.filter((l) => /^\s+\d+ (passed|skipped|flaky)/.test(l)) : lines.slice(last + 1);
      console.log(`${name}: ${code === 0 ? "passed" : "FAILED"} in ${Math.round((Date.now() - start) / 1000)} s (${logFile})`);
      console.log(summary.join("\n"));
      resolve(code === 0);
    }));
  });
}

if (!process.env.E2E_PREBUILT) {
  const build = spawnSync("npx", ["vite", "build", "--logLevel", "warn"], { cwd: WEB, env, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
rmSync(RESULTS, { recursive: true, force: true });
mkdirSync(RESULTS, { recursive: true });

const passed: boolean[] = [];
if (availableParallelism() >= 4) passed.push(...await Promise.all(halves.map(run)));
else for (const half of halves) passed.push(await run(half));
process.exit(passed.every(Boolean) ? 0 : 1);
