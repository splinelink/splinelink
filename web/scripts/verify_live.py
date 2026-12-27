"""Is the live site the code in this repository?

    uv run python web/scripts/verify_live.py            # from the repository's root; about a minute

Reads https://splinelink.com/build.json (the commit the site says it was built from, and the settings of
that build), builds that commit again in a temporary folder, and compares every file with what the site
serves, byte for byte, and the security headers. Needs git, uv and Node 22, as Deploy uses. Exits 0 if
everything is the same, 1 if not. .github/workflows/verify.yml runs it every day and after each Deploy.

What it can't show: what the site serves to somebody else or at another time, files on the site that the
build doesn't have, and what the relay runs (the pages encrypt before anything reaches it).

--dist FOLDER compares a build that is already there; --site URL another address.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SITE = "https://splinelink.com"
# Cloudflare can add its analytics to the pages on their way out (a setting in its dashboard, not in this
# repository). The site's security policy keeps it from running. Reported, and left out of the comparison.
CLOUDFLARE_SCRIPT = re.compile(
    rb"(?:<!-- Cloudflare Pages Analytics -->)?"
    rb"<script[^<>]*\ssrc=[\"']https://static\.cloudflareinsights\.com/beacon\.min\.js[^\"'<>]*[\"'][^<>]*></script>"
    rb"(?:<!-- Cloudflare Pages Analytics -->)?\n?")


def fetch(url: str) -> tuple[int, bytes, dict[str, str]]:
    request = urllib.request.Request(url, headers={"User-Agent": "splinelink-verify", "Cache-Control": "no-cache"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=30) as r:
                return r.status, r.read(), {k.lower(): v for k, v in r.headers.items()}
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt == 2:
                return e.code, e.read(), {k.lower(): v for k, v in e.headers.items()}
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
    raise AssertionError("unreachable")


def address(site: str, file: str) -> str:
    """Where the site serves a file of the build (web/wrangler.toml: html_handling, not_found_handling)."""
    if file == "404.html":
        file = "no-such-page-verify-live"
    elif file == "index.html" or file.endswith("/index.html"):
        file = file[: -len("index.html")]
    return f"{site}/{urllib.parse.quote(file)}"


def compare(site: str, dist: Path, file: str) -> str:
    """'same', 'same but for Cloudflare's script', or what is different."""
    status, live, _ = fetch(address(site, file))
    if status != (404 if file == "404.html" else 200):
        return f"the site answers {status}"
    built = (dist / file).read_bytes()
    if live == built:
        return "same"
    if file.endswith(".html") and CLOUDFLARE_SCRIPT.sub(b"", live, count=1) == built:
        return "same but for Cloudflare's script"
    return f"different ({len(live)} bytes on the site, {len(built)} in the build)"


def compare_headers(site: str, dist: Path) -> list[str]:
    """The headers dist/_headers sets for every page (its /* block) that the home page lacks or has otherwise."""
    wanted: dict[str, str] = {}
    pattern = ""
    for line in (dist / "_headers").read_text().splitlines():
        if line and not line.startswith(" "):
            pattern = line
        elif pattern == "/*" and ":" in line:
            name, value = line.strip().split(": ", 1)
            wanted[name] = value
    live = fetch(f"{site}/")[2]
    return [f"{name}: {live.get(name.lower())!r}, not {value!r}" for name, value in wanted.items() if live.get(name.lower()) != value]


def build(record: dict[str, str], folder: Path) -> Path:
    """The commit of a build record, built with its settings, as deploy.yml builds it. Its dist/."""
    def run(*args: str, cwd: Path, env: dict[str, str] | None = None) -> None:
        print("$", *args, flush=True)
        done = subprocess.run(args, cwd=cwd, env=env, capture_output=True, text=True)
        if done.returncode:
            raise ValueError(f"{' '.join(args)} failed:\n{done.stdout[-3000:]}{done.stderr[-3000:]}")

    commit = record["commit"]
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError(f"the site's build.json names no commit ({commit!r})")
    if subprocess.run(["git", "cat-file", "-e", f"{commit}^{{commit}}"], cwd=ROOT, capture_output=True).returncode:
        raise ValueError(f"the site says it was built from {commit}, which isn't in this clone: git pull, or it was never published")
    run("git", "clone", "--quiet", "--no-checkout", str(ROOT), str(folder), cwd=ROOT)
    run("git", "checkout", "--quiet", "--detach", commit, cwd=folder)
    web = folder / "web"
    env = {k: v for k, v in os.environ.items() if not k.startswith("VITE_") and k != "VIRTUAL_ENV"}
    env |= {"BUILD_ID": record["build"], "BUILD_COMMIT": commit, "VITE_RELAY_URL": record["relay"], "VITE_BUY_URL": record["buy"]}
    run("npm", "ci", cwd=web, env=env)
    run("npm", "run", "assets", cwd=web, env=env)
    run("npm", "run", "build", cwd=web, env=env)
    return web / "dist"


def verify(site: str, dist: Path) -> bool:
    files = sorted(p.relative_to(dist).as_posix() for p in dist.rglob("*") if p.is_file())
    files.remove("_headers")   # settings for Cloudflare, which it doesn't serve: compare_headers
    with ThreadPoolExecutor(8) as pool:
        results = dict(zip(files, pool.map(lambda f: compare(site, dist, f), files), strict=True))
    scripted = [f for f, r in results.items() if r == "same but for Cloudflare's script"]
    wrong = {f: r for f, r in results.items() if r != "same" and f not in scripted}
    headers = compare_headers(site, dist)
    print(f"{len(files) - len(scripted) - len(wrong)} of {len(files)} files are the same, byte for byte.")
    if scripted:
        print(f"{len(scripted)} pages are the same but for the analytics script that Cloudflare adds, which the "
              f"site's security policy blocks: {', '.join(scripted)}")
    for file, result in wrong.items():
        print(f"NOT THE SAME: {file}: {result}")
    for header in headers:
        print(f"NOT THE SAME: header {header}")
    return not wrong and not headers


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--site", default=SITE)
    ap.add_argument("--dist", type=Path, help="a build to compare, instead of building the site's commit")
    args = ap.parse_args()
    site = args.site.rstrip("/")
    try:
        if args.dist:
            same = verify(site, args.dist)
        else:
            status, body, _ = fetch(f"{site}/build.json")
            if status != 200:
                raise ValueError(f"{site}/build.json answers {status}: the site doesn't say what it was built from")
            record = json.loads(body)
            print(f"The site says: build {record['build']}, commit {record['commit']}, relay {record['relay'] or 'none'}, "
                  f"checkout {record['buy'] or 'none'}")
            with tempfile.TemporaryDirectory(prefix="splinelink-verify-") as folder:
                same = verify(site, build(record, Path(folder) / "splinelink"))
    except ValueError as e:
        print(f"Not checked: {e}", file=sys.stderr)
        return 1
    print("The live site is this repository's code." if same else "The live site is NOT what this commit builds.")
    return 0 if same else 1


if __name__ == "__main__":
    sys.exit(main())
