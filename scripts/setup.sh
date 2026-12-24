#!/bin/sh
# Writes the .env the quickstart runs with: random keys, and the strongest isolation this Docker has.
set -eu
target="${1:-$(dirname "$0")/../.env}"

if [ -e "$target" ]; then
  echo "$target already exists, left as it is"
  exit 0
fi

random_hex() {
  od -An -tx1 -N "$1" /dev/urandom | tr -d ' \n'
}

runtimes="$(docker info --format '{{range $name, $_ := .Runtimes}}{{$name}} {{end}}')"
case " $runtimes " in
  *" runsc "*) isolation=gvisor ;;
  *) isolation=container ;;
esac

umask 077
cat >"$target" <<ENV
# What you sign in with. Change it to your own if you like: at least 12 characters.
BUILDER_PASSWORD=$(random_hex 12)

# The scripted stand-in answers until you name a model. For a real one, empty
# COMPOSE_PROFILES, fill in the lines below it and run \`docker compose up -d\`.
COMPOSE_PROFILES=scripted
MODEL_NAME=
# anthropic, openai or openai-compatible. The last one needs MODEL_PROVIDER_URL.
MODEL_PROVIDER=
MODEL_PROVIDER_KEY=
MODEL_PROVIDER_URL=
# Stops the model when this much was spent in a month.
MODEL_MONTHLY_USD=

ISOLATION=$isolation
SANDBOX_API_KEY=$(random_hex 32)
SANDBOX_SIGNING_SECRET=$(random_hex 32)
DEPLOY_API_KEY=$(random_hex 32)
DEPLOY_ENCRYPTION_KEY=$(random_hex 32)
MODELS_ADMIN_KEY=$(random_hex 32)
MODELS_ENCRYPTION_KEY=$(random_hex 32)
MODELS_DB_PASSWORD=$(random_hex 24)
POSTGRES_PASSWORD=$(random_hex 24)

# For apps that keep rows. Take the # away to give the first such app a Postgres.
# COMPOSE_FILE=compose.yaml:compose.database.yaml
DATABASES_ADMIN_KEY=$(random_hex 32)
APP_DB_PASSWORD=$(random_hex 24)
OWNER_DB_PASSWORD=$(random_hex 24)
MANAGER_DB_PASSWORD=$(random_hex 24)
LOADER_DB_PASSWORD=$(random_hex 24)
ENV
echo "wrote $target"
if [ "$isolation" = container ]; then
  echo "This Docker has no gVisor (runsc), so apps will share its kernel."
  echo "That is fine for a try on your own machine. Do not let others use it this way."
fi
