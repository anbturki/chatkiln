#!/bin/sh
# Removes the workspaces and the published apps, which Compose does not know about. Run it before `docker compose down`.
set -eu
cd "$(dirname "$0")/.."
docker compose stop builder sandbox deploy
docker compose exec -T sandbox-driver node server/src/driver/main.ts remove-all
docker compose exec -T deploy-driver node server/src/driver/main.ts remove-all
