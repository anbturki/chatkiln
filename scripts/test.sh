#!/bin/sh
# Runs every test against the quickstart's own containers, on their own ports, and removes them.
set -eu
cd "$(dirname "$0")/.."

work="$(mktemp -d)"
env_file="$work/env"
export INSTALL=chatkiln-test COMPOSE_PROJECT_NAME=chatkiln-test COMPOSE_ENV_FILES="$env_file"
export COMPOSE_FILE=compose.yaml:compose.database.yaml
export BUILDER_PORT=3455 PREVIEW_PORT=3456 APPS_PORT=3457
export SANDBOX_NETWORK_POOL=10.216.0.0/16 DEPLOY_NETWORK_POOL=10.217.0.0/16
export BUILDER_API_KEY=a-key-that-only-the-tests-use-and-know

finish() {
  status=$?
  [ "$status" -eq 0 ] || docker compose logs --tail 60 || true
  sh scripts/remove-apps.sh >/dev/null 2>&1 || true
  docker compose down --volumes --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$work"
  exit "$status"
}

# Set ISOLATION to insist on one, as CI does.
wanted="${ISOLATION:-}"
sh scripts/setup.sh "$env_file"
trap finish EXIT
trap 'exit 130' INT TERM
set -a
. "$env_file"
set +a
ISOLATION="${wanted:-$ISOLATION}"
docker compose build builder starter
docker compose up --detach --wait
docker compose logs sandbox-driver | grep -F "\"isolation\":\"$ISOLATION\""
docker compose logs deploy-driver | grep -F "\"isolation\":\"$ISOLATION\""
node --test server/test/builder.test.ts
# An install runs the published image of its version. CI has the one built here stand in for it.
if [ -n "${CI:-}" ]; then
  version="$(node -p 'require("./client/package.json").version')"
  docker tag chatkiln:local "ghcr.io/anbturki/chatkiln:$version"
  docker tag chatkiln-starter:local "ghcr.io/anbturki/chatkiln-starter:$version"
  node --test server/test/setup.test.ts
fi
