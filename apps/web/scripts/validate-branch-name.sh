#!/usr/bin/env sh
# Validates a branch name against the required "<prefix>/<name>" rule.
#
# Usage:
#   validate-branch-name.sh <branch-name>
#   validate-branch-name.sh            # defaults to the current branch
#
# Exit 0 = valid (or an exempt long-lived branch), 1 = invalid.
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$DIR/rules.sh"

BRANCH=${1:-$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '')}

if [ -z "$BRANCH" ] || [ "$BRANCH" = "HEAD" ]; then
  # Detached HEAD (typical in CI) — there is no branch name to check here.
  exit 0
fi

for b in $EXEMPT_BRANCHES; do
  [ "$BRANCH" = "$b" ] && exit 0
done

PREFIX_RE=$(printf '%s' "$BRANCH_PREFIXES" | tr ' ' '|')

if printf '%s' "$BRANCH" | grep -Eq "^(${PREFIX_RE})/.+"; then
  exit 0
fi

ALLOWED=$(for p in $BRANCH_PREFIXES; do printf '%s/ ' "$p"; done)
{
  echo "✗ Invalid branch name:  $BRANCH"
  echo
  echo "  Branch names must start with one of:"
  echo "      $ALLOWED"
  echo "  Example:  feature/course-import"
} >&2
exit 1
