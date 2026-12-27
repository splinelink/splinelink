"""Publishing to the public repository (.github/scripts/publish.sh), with GitHub played by a folder and a
stand-in for `gh`: what is pushed, by whom, and what stops it."""

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / ".github" / "scripts" / "publish.sh"
PUBLIC = "splinelink/splinelink"

pytestmark = pytest.mark.skipif(not (shutil.which("bash") and shutil.which("git") and shutil.which("jq")),
                                reason="needs bash, git and jq")

# Answers as GitHub would from the files in $FAKE: `repo` holds "full_name visibility" of whatever answers at the
# public name, `rules` the rulesets' names. Logs each call.
GH = r"""#!/usr/bin/env bash
echo "$*" >> "$FAKE/calls"
case "$*" in
  *"-X POST orgs/"*) echo "splinelink/splinelink public" > "$FAKE/repo" ;;
  *"-X POST"*"/rulesets"*) cat > "$FAKE/body"; jq -r .name "$FAKE/body" >> "$FAKE/rules"; cat "$FAKE/body" >> "$FAKE/bodies" ;;
  *"-X PATCH"*|*"-X PUT"*|*"/dispatches"*|*"/rerun-failed-jobs"*) ;;
  *"/web.yml/runs"*) cat "$FAKE/failed" 2>/dev/null || true ;;
  *"/rulesets"*) cat "$FAKE/rules" 2>/dev/null || true ;;
  *) cat "$FAKE/repo" 2>/dev/null || exit 1 ;;
esac
"""


class Fake:
    def __init__(self, tmp: Path):
        self.dir, self.work, self.public = tmp / "fake", tmp / "work", tmp / "public.git"
        self.dir.mkdir()
        (tmp / "bin").mkdir()
        gh = tmp / "bin" / "gh"
        gh.write_text(GH)
        gh.chmod(0o755)
        self.env = {
            "PATH": f"{tmp / 'bin'}:{os.environ['PATH']}", "HOME": str(tmp), "FAKE": str(self.dir),
            "PUBLIC": PUBLIC, "GH_TOKEN": "t0ken", "APP_ID": "123", "PRIVATE_NAMES": r"jane|\bdoe\b", "DEPLOY": "true", "SETTLE": "0",
            "GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": f"url.{self.public}.insteadOf",
            "GIT_CONFIG_VALUE_0": f"https://github.com/{PUBLIC}.git",
        }
        self.git("init", "--quiet", "--bare", str(self.public), cwd=tmp)
        self.git("init", "--quiet", "-b", "main", str(self.work), cwd=tmp)
        self.commit("README.md", "splinelink")

    def git(self, *args: str, cwd: Path | None = None) -> str:
        return subprocess.run(["git", *args], cwd=cwd or self.work, env=self.env, check=True, capture_output=True, text=True).stdout

    def commit(self, file: str, content: str | bytes) -> None:
        (self.work / file).write_bytes(content if isinstance(content, bytes) else content.encode())
        self.git("add", "-A")
        self.git("-c", "user.name=Jane Doe", "-c", "user.email=jane@example.com", "commit", "--quiet", "-m", f"Jane's {file}")

    def publish(self, **env: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(["bash", str(SCRIPT)], cwd=self.work, env=self.env | env, capture_output=True, text=True)

    def log(self) -> list[str]:
        out = subprocess.run(["git", "log", "--format=%an <%ae>|%cn <%ce>|%s", "main"], cwd=self.public, env=self.env,
                             capture_output=True, text=True)
        return out.stdout.splitlines()

    def calls(self) -> str:
        calls = self.dir / "calls"
        return calls.read_text() if calls.exists() else ""


@pytest.fixture
def fake(tmp_path):
    return Fake(tmp_path)


US = "splinelink <contact@splinelink.com>"


def test_the_first_time_it_makes_the_repository_locks_it_and_publishes_one_commit(fake):
    fake.commit("a.txt", "one")
    done = fake.publish(MESSAGE="First")
    assert done.returncode == 0, done.stdout + done.stderr
    assert fake.log() == [f"{US}|{US}|First"]                      # not the two commits by Jane
    assert fake.git("rev-parse", "main^{tree}", cwd=fake.public) == fake.git("rev-parse", "HEAD^{tree}")
    calls = fake.calls().splitlines()
    assert any("-X POST orgs/splinelink/repos" in c and "visibility=public" in c for c in calls)
    assert "deploy.yml/dispatches" in calls[-1]
    rulesets = json.loads("[" + (fake.dir / "bodies").read_text().replace("}\n{", "},{") + "]")
    assert [r["target"] for r in rulesets] == ["branch", "tag"]
    assert all(r["bypass_actors"] == [{"actor_id": 123, "actor_type": "Integration", "bypass_mode": "always"}] for r in rulesets)


def test_each_time_after_that_adds_one_commit(fake):
    assert fake.publish(MESSAGE="First").returncode == 0
    fake.commit("b.txt", "two")
    fake.commit("c.txt", "three")
    assert fake.publish(MESSAGE="Second").returncode == 0
    assert fake.log() == [f"{US}|{US}|Second", f"{US}|{US}|First"]
    assert fake.calls().count("-X POST orgs/") == 1 and fake.calls().count("-X POST repos/splinelink/splinelink/rulesets") == 2


def test_with_nothing_new_it_only_deploys(fake):
    assert fake.publish().returncode == 0
    before = fake.log()
    done = fake.publish()
    assert done.returncode == 0 and "published already" in done.stdout
    assert fake.log() == before and fake.calls().count("dispatches") == 2


def test_with_nothing_new_a_failed_web_runs_again_before_deploy(fake):
    (fake.dir / "failed").write_text("77\n")
    assert fake.publish().returncode == 0
    assert "rerun" not in fake.calls()            # the push has just started a new one
    assert fake.publish().returncode == 0
    calls = fake.calls().splitlines()
    assert "actions/runs/77/rerun-failed-jobs" in calls[-2] and "dispatches" in calls[-1]


def test_it_can_publish_without_deploying(fake):
    assert fake.publish(DEPLOY="false").returncode == 0
    assert len(fake.log()) == 1 and "dispatches" not in fake.calls()


@pytest.mark.parametrize("file, content", [("a.txt", "by JANE"), ("doe.txt", "x"), ("a.bin", b"\0\1jane\0")])
def test_a_private_name_stops_it_before_anything_is_public(fake, file, content):
    fake.commit(file, content)
    done = fake.publish()
    assert done.returncode == 1 and "Not published" in done.stdout
    assert fake.log() == [] and fake.calls() == ""


def test_a_private_name_inside_a_gz_or_in_the_message_stops_it(fake):
    assert fake.publish(MESSAGE="Thanks, Jane").returncode == 1
    import gzip
    fake.commit("a.json.gz", gzip.compress(b'{"by": "jane"}'))
    assert fake.publish().returncode == 1
    assert fake.log() == [] and fake.calls() == ""


@pytest.mark.parametrize("names", ["", "jane|("])
def test_without_a_usable_list_of_names_nothing_is_published(fake, names):
    assert fake.publish(PRIVATE_NAMES=names).returncode == 1
    assert fake.log() == [] and fake.calls() == ""


def test_the_renamed_private_repository_is_not_taken_for_the_public_one(fake):
    """GitHub answers at a renamed repository's old name with the renamed one."""
    (fake.dir / "repo").write_text("splinelink/splinelink-dev private\n")
    assert fake.publish().returncode == 0
    assert "-X POST orgs/splinelink/repos" in fake.calls()


def test_it_does_not_push_to_a_private_repository(fake):
    (fake.dir / "repo").write_text("splinelink/splinelink private\n")
    done = fake.publish()
    assert done.returncode == 1 and "public repository" in done.stdout
    assert fake.log() == []
