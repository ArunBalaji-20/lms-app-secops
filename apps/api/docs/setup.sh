#!/usr/bin/env bash
#
# Local dev setup script for the LMS API
#
# Usage: ./setup-dev.sh
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
API_DIR="$SCRIPT_DIR/api"

log() { printf '\n\033[1;34m==>\033[0m %s\n' "$1"; }
err() { printf '\n\033[1;31mError:\033[0m %s\n' "$1" >&2; }

# ---------------------------------------------------------------------------
# 0. Prerequisite checks
# ---------------------------------------------------------------------------
log "Checking prerequisites"

if ! command -v node >/dev/null 2>&1; then
  err "Node.js is not installed. Node.js 20+ is required."
  exit 1
fi

NODE_MAJOR="$(node -v | sed 's/^v//' | cut -d. -f1)"
if [ "$NODE_MAJOR" -lt 20 ]; then
  err "Node.js 20+ is required (found $(node -v))."
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  err "Docker is not installed. Docker Desktop is required for local Postgres."
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  err "Docker daemon is not running. Please start Docker Desktop and re-run this script."
  exit 1
fi

if [ ! -d "$API_DIR" ]; then
  err "Could not find an 'api' directory next to this script ($API_DIR)."
  exit 1
fi

log "Prerequisites OK (Node $(node -v), Docker running)"

# ---------------------------------------------------------------------------
# 1. Environment file
# ---------------------------------------------------------------------------
cd "$API_DIR"

if [ -f .env ]; then
  log ".env already exists, leaving it as-is"
else
  log "Creating .env from .env.example"
  cp .env.example .env

  GENERATED_SECRET="dev-secret-change-me-$(date +%s)"
  if grep -q '^NEXTAUTH_SECRET=' .env; then
    # Portable in-place sed for both GNU and BSD/macOS sed
    sed -i.bak "s|^NEXTAUTH_SECRET=.*|NEXTAUTH_SECRET=${GENERATED_SECRET}|" .env
    rm -f .env.bak
  else
    echo "NEXTAUTH_SECRET=${GENERATED_SECRET}" >> .env
  fi
  log "Set NEXTAUTH_SECRET in .env (edit it yourself if you'd like a different value)"
fi

# ---------------------------------------------------------------------------
# 2. Start Postgres
# ---------------------------------------------------------------------------
log "Starting Postgres via docker-compose (port 5433)"
docker-compose up -d

# ---------------------------------------------------------------------------
# 3. Install dependencies (in case this is a first-time clone)
# ---------------------------------------------------------------------------
if [ ! -d node_modules ]; then
  log "Installing npm dependencies"
  npm install
fi

# ---------------------------------------------------------------------------
# 4. Run migrations
# ---------------------------------------------------------------------------
log "Running Prisma migrations"
npx prisma migrate dev --name init

# ---------------------------------------------------------------------------
# 5. Seed dev users
# ---------------------------------------------------------------------------
log "Seeding dev users and printing tokens"
npm run db:seed

# ---------------------------------------------------------------------------
# 6. Start the dev server
# ---------------------------------------------------------------------------
log "Starting API server on :4000 (Ctrl+C to stop)"
npm run dev