#!/usr/bin/env sh
# Validates every commit in a range: author email + message format.
#
# Usage:  validate-commit-range.sh <base-ref> <head-ref>
#   Checks the commits reachable from <head-ref> but not <base-ref>
#   (i.e. exactly what a merge request would add).
#
# Exit 0 = all commits valid, 1 = one or more failed.
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$DIR/rules.sh"

BASE=${1:?usage: validate-commit-range.sh <base-ref> <head-ref>}
HEAD_REF=${2:?usage: validate-commit-range.sh <base-ref> <head-ref>}

COMMITS=$(git rev-list "${BASE}..${HEAD_REF}")

if [ -z "$COMMITS" ]; then
  echo "✓ no new commits to validate in ${BASE}..${HEAD_REF}"
  exit 0
fi

FAIL=0
for sha in $COMMITS; do
  short=$(git rev-parse --short "$sha")

  # Skip merge commits (2+ parents) — their messages are auto-generated.
  if [ "$(git rev-list --parents -n 1 "$sha" | wc -w)" -gt 2 ]; then
    continue
  fi

  email=$(git log -1 --format='%ae' "$sha")
  case "$email" in
    *@"$EMAIL_DOMAIN") : ;;
    *)
      echo "✗ $short  author email '$email' is not @$EMAIL_DOMAIN" >&2
      FAIL=1 ;;
  esac

  if ! git log -1 --format='%B' "$sha" | "$DIR/validate-commit-msg.sh" >/dev/null 2>&1; then
    echo "✗ $short  bad commit message: $(git log -1 --format='%s' "$sha")" >&2
    FAIL=1
  fi
done

if [ "$FAIL" -ne 0 ]; then
  {
    echo
    echo "Commit rules failed for ${BASE}..${HEAD_REF}."
    echo "Fix locally with:  git rebase -i $BASE"
    echo "  - reword    to fix a message"
    echo "  - or:  git rebase -i $BASE --exec 'git commit --amend --reset-author --no-edit'"
    echo "         (after: git config user.email you@$EMAIL_DOMAIN) to fix the author"
    echo "Then:  git push --force-with-lease"
  } >&2
  exit 1
fi

echo "✓ all commits in ${BASE}..${HEAD_REF} satisfy the rules"
