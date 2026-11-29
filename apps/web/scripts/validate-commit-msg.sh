#!/usr/bin/env sh
# Validates a single commit message against the "<type>: <description>" rule.
#
# Usage:
#   validate-commit-msg.sh <path-to-message-file>   # git commit-msg hook passes this
#   echo "feature: ..." | validate-commit-msg.sh    # or read the message from stdin
#
# Exit 0 = valid (or an auto-generated commit that is exempt), 1 = invalid.
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$DIR/rules.sh"

if [ $# -ge 1 ] && [ -f "$1" ]; then
  MSG=$(cat "$1")
else
  MSG=$(cat)
fi

SUBJECT=$(printf '%s\n' "$MSG" | sed -n '1p')

# Auto-generated commits Git/GitLab create for you — nothing to enforce.
case "$SUBJECT" in
  'Merge '*|'Revert "'*|'fixup! '*|'squash! '*|'Apply '*' suggestion'*)
    exit 0 ;;
esac

TYPES_RE=$(printf '%s' "$COMMIT_TYPES" | tr ' ' '|')

if printf '%s' "$SUBJECT" | grep -Eq "^(${TYPES_RE}): .+"; then
  exit 0
fi

{
  echo "✗ Invalid commit message:"
  echo
  echo "      $SUBJECT"
  echo
  echo "  Required format:  <type>: <description>"
  echo "  Example:          feature: add auth endpoint"
  echo
  echo "  Allowed types:    $COMMIT_TYPES"
} >&2
exit 1
