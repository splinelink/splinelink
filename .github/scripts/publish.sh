#!/usr/bin/env bash
# Publishes this commit's files to the public repository as one new commit there (publish.yml).
# Every call that the public can see is made with the publisher app's token, so that it is the app's.
#
# Makes the public repository if there is none, and before each push sees that only the app can push
# to it. Files the public repository already has are not published again. Then starts Deploy there, and
# what a person would otherwise have to click there: Web again if it failed, the daily check if GitHub turned it off.
#
#   PUBLIC         owner/name of the public repository
#   GH_TOKEN       the publisher app's installation token
#   APP_ID         the publisher app's id (a number)
#   PRIVATE_NAMES  an extended regular expression, matched without case: what must never be published
#   MESSAGE        the commit's message
#   DEPLOY         "true" to start Deploy
set -euo pipefail

fail() { echo "::error::$1"; exit 1; }

: "${PUBLIC:?}" "${GH_TOKEN:?}"
[[ "${APP_ID:-}" =~ ^[0-9]+$ ]] || fail "PUBLISHER_APP_ID must be the app's id, a number (web/README.md, Publishing)."
[ -n "${PRIVATE_NAMES:-}" ] || fail "PRIVATE_NAMES is not set: nothing is published without the check for names (web/README.md, Publishing)."
MESSAGE=${MESSAGE:-splinelink}
owner=${PUBLIC%/*} name=${PUBLIC#*/}
# The token goes to git in a header, not in an address that an error message could show.
auth=$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)
echo "::add-mask::$auth"
public_git() { git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $auth" "$@"; }

# --- Nothing personal: in the files, their names or the message. grep exits 1 when it finds nothing.
rc=0; grep -iE -e "$PRIVATE_NAMES" /dev/null || rc=$?
[ $rc = 1 ] || fail "PRIVATE_NAMES isn't a valid regular expression."
bad=0
if git grep -aniE -e "$PRIVATE_NAMES" HEAD -- | cut -c1-200; then bad=1; fi
if grep -niE -e "$PRIVATE_NAMES" <(git ls-tree -r --name-only HEAD); then bad=1; fi
if grep -niE -e "$PRIVATE_NAMES" <<< "$MESSAGE"; then bad=1; fi
for file in $(git ls-tree -r --name-only HEAD | grep '\.gz$'); do
  if grep -aciE -e "$PRIVATE_NAMES" <(git show "HEAD:$file" | gzip -dc) > /dev/null; then echo "$file (inside)"; bad=1; fi
done
[ $bad = 0 ] || fail "Not published: the names above are in what would be published."

# --- The public repository. An old name of a renamed repository answers with that repository, so the
# name in the answer is compared: this must never take the private one for the public one.
state=$(gh api "repos/$PUBLIC" --jq '"\(.full_name) \(.visibility)"' 2>/dev/null) || state=""
if [ "${state% *}" != "$PUBLIC" ]; then
  echo "Making $PUBLIC."
  gh api -X POST "orgs/$owner/repos" -f name="$name" -f visibility=public -F private=false \
    -f description="Measure any curve with a 3D-printed chain and a phone photo, then put it into CAD" \
    -f homepage="https://splinelink.com" > /dev/null
  state=$(gh api "repos/$PUBLIC" --jq '"\(.full_name) \(.visibility)"')
fi
[ "$state" = "$PUBLIC public" ] || fail "Expected $PUBLIC to be a public repository; GitHub says: $state."

# Nothing that a person would answer there under their own name; questions go to support@splinelink.com.
gh api -X PATCH "repos/$PUBLIC" -F has_issues=false -F has_wiki=false -F has_projects=false \
  -F has_pull_requests=false > /dev/null

# Only the app may push, make or delete branches and tags: not an owner by mistake either.
rules=$(gh api "repos/$PUBLIC/rulesets" --jq '.[] | select(.enforcement == "active") | .name')
for target in branch tag; do
  ruleset="Only the publisher ($target)"
  grep -qxF "$ruleset" <<< "$rules" && continue
  jq -n --arg name "$ruleset" --arg target "$target" --argjson app "$APP_ID" '{
    name: $name, target: $target, enforcement: "active",
    bypass_actors: [{actor_id: $app, actor_type: "Integration", bypass_mode: "always"}],
    conditions: {ref_name: {include: ["~ALL"], exclude: []}},
    rules: [{type: "creation"}, {type: "update"}, {type: "deletion"}, {type: "non_fast_forward"}]
  }' | gh api -X POST "repos/$PUBLIC/rulesets" --input - > /dev/null
done

# --- One commit with this commit's files, on top of what is published.
url="https://github.com/$PUBLIC.git"
tree=$(git rev-parse 'HEAD^{tree}')
parent=$(public_git ls-remote "$url" refs/heads/main | cut -f1)
if [ -n "$parent" ]; then
  public_git fetch --quiet --no-tags --depth=1 "$url" "$parent"
fi
if [ -n "$parent" ] && [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
  commit=$parent
  echo "The files are published already, as ${commit::7}."
  again=true
else
  export TZ=UTC GIT_AUTHOR_NAME=splinelink GIT_AUTHOR_EMAIL=contact@splinelink.com
  export GIT_COMMITTER_NAME=$GIT_AUTHOR_NAME GIT_COMMITTER_EMAIL=$GIT_AUTHOR_EMAIL
  commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "$MESSAGE")
  public_git push --quiet "$url" "$commit:refs/heads/main"
  echo "Published as ${commit::7}."
fi
summary=${GITHUB_STEP_SUMMARY:-/dev/stdout}
echo "Published: https://github.com/$PUBLIC/commit/$commit" >> "$summary"

# GitHub turns a schedule off after 60 days without a commit. Not known yet on a first push, when it is on.
gh api -X PUT "repos/$PUBLIC/actions/workflows/verify.yml/enable" > /dev/null 2>&1 || true

# --- Deploy, there. GitHub needs a moment to know the workflows of a first push.
if [ "${DEPLOY:-}" = true ]; then
  if [ "${again:-}" = true ]; then
    # Deploy waits for Web, so a failed one is run again; one that is going or has passed is left alone.
    last=$(gh api "repos/$PUBLIC/actions/workflows/web.yml/runs?branch=main&per_page=1" \
      --jq '.workflow_runs[0] | select(.status == "completed" and .conclusion != "success") | .id')
    if [ -n "$last" ]; then
      gh api -X POST "repos/$PUBLIC/actions/runs/$last/rerun-failed-jobs" > /dev/null
      echo "Web had failed there; it runs again." >> "$summary"
      sleep "${SETTLE:-15}"    # until GitHub shows it as running, or Deploy would see the failure
    fi
  fi
  for attempt in 1 2 3 4 5 6; do
    if gh api -X POST "repos/$PUBLIC/actions/workflows/deploy.yml/dispatches" -f ref=main; then
      echo "Deploy started; it waits for Web: https://github.com/$PUBLIC/actions" >> "$summary"
      exit 0
    fi
    [ "$attempt" = 6 ] || sleep 10
  done
  fail "Published, but Deploy did not start. Run Publish again: it only starts Deploy when nothing has changed."
fi
