#!/usr/bin/env sh
# Points this checkout's Git at the tracked .githooks/ directory.
#
# Runs automatically via the package.json "prepare" script on `npm install`,
# and can be run by hand:  sh scripts/install-hooks.sh
#
# To undo:  git config --unset core.hooksPath
set -eu

ROOT=$(git rev-parse --show-toplevel 2>/dev/null || true)
[ -z "$ROOT" ] && exit 0   # not a git checkout (e.g. a source tarball) — nothing to do

git -C "$ROOT" config core.hooksPath .githooks
chmod +x "$ROOT"/.githooks/* "$ROOT"/scripts/*.sh 2>/dev/null || true

echo "✓ git hooks active (core.hooksPath = .githooks)"
