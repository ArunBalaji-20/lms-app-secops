#!/usr/bin/env sh
# Install project git hooks for every developer.
# Run once after cloning: sh scripts/install-hooks.sh

set -e

HOOKS_SRC="$(dirname "$0")/hooks"
HOOKS_DIR="$(git rev-parse --show-toplevel)/.git/hooks"

if [ ! -d "$HOOKS_DIR" ]; then
  echo "ERROR: .git/hooks directory not found. Are you inside a git repo?"
  exit 1
fi

for hook in commit-msg pre-commit pre-push; do
  src="$HOOKS_SRC/$hook"
  dst="$HOOKS_DIR/$hook"

  if [ ! -f "$src" ]; then
    echo "SKIP: $src not found"
    continue
  fi

  cp "$src" "$dst"
  chmod +x "$dst"
  echo "Installed: $hook"
done

echo ""
echo "Git hooks installed. Happy coding!"
echo ""
echo "Remember:"
echo "  git config user.email yourname@presidio.com"
