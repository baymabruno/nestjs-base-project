#!/usr/bin/env bash
#
# Installs and runs the application with Docker.
#
# The three everyday commands:
#
#   ./setup.sh local            start the app on this machine (installs it the
#                               first time): an API and a site per game, and
#                               the database, in Docker
#   ./setup.sh deploy           publish the API and the site of each game in
#                               Cloud Run, with
#                               the migrations run from here on the production
#                               database (.env.production)
#   ./setup.sh import [game] [period]
#                               update the production data from here: the
#                               migrations, then one collection of each game
#                               (dota2, battlefield-6 or all, the default), in
#                               the database of .env.production; the site cache
#                               is cleared at the end. The period (Dota 2
#                               only): the days of the STRATZ data by role
#                               fetched again, in hours or days (e.g. 36h, 3d;
#                               at most 14d; default 14d); the days older than
#                               14 are always deleted. Takes the same variables
#                               as backfill (below), e.g.
#                               ./setup.sh import dota2 3d
#                               BF6_MAX_SECONDS=600 ./setup.sh import battlefield-6
#
# Usage: ./setup.sh <command> [dev|prod]
#
#   install   check requirements, create .env, build the image and start the app
#   start     start the app without rebuilding the image
#   stop      stop and remove the containers
#   restart   restart the containers
#   logs      follow the application logs
#   status    show the containers and PM2 status
#   metabase  start Metabase with the statistics dashboard (dev only)
#
# The environment defaults to "dev".
#
# Usage: ./setup.sh backfill [dota2|battlefield-6|all] [dev|prod]
#
#   backfill  one collection run of the game (all, the default: dota2, then
#             battlefield-6), the same as GET /api/v1/<game>/ingestion/run,
#             in the API container of the game and the database of the .env,
#             then clears the cache of the site of the game; the app must be
#             running. These variables, set before the command, change the
#             run (docs/COMANDOS.md), in backfill and import, e.g.
#             BF6_MAX_SECONDS=600 ./setup.sh backfill battlefield-6
#               dota2:         INGESTION_MINUTES INGESTION_MAX_SECONDS
#                              DETAILS_PER_MINUTE
#               battlefield-6: BF6_MAX_SECONDS BF6_PLAYERS_PER_RUN
#                              BF6_SEED_NAMES_PER_RUN BF6_DICTIONARY_SCAN
#                              BF6_DISCOVER_SERVER_OWNERS
#
# Usage: ./setup.sh rename <new-name>
#
#   rename    renames the project (package, containers, images, JWT issuer...)
#             to start a new project from this base

set -euo pipefail

cd "$(dirname "$0")"

COMMAND="${1:-}"
ENVIRONMENT="${2:-dev}"
PROJECT="dota-metrics"
# the games, by their GAME value (src/config/games.ts)
GAMES="dota2 battlefield-6"
# the API container of the first game also runs the commands that are not of
# a game: migrations, Metabase setup
CONTAINER="$PROJECT-dota2"
HEALTH_TIMEOUT=180

# When running inside the setup container (docker-compose.setup.yml)
if [ -f /.dockerenv ]; then
  SETUP_CMD="docker-compose -f docker-compose.setup.yml run --rm setup"
else
  SETUP_CMD="./setup.sh"
fi

info() { printf '\033[34m==>\033[0m %s\n' "$*"; }
success() { printf '\033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '\033[33m!\033[0m %s\n' "$*"; }
fail() {
  printf '\033[31m✖\033[0m %s\n' "$*" >&2
  exit 1
}

usage() {
  # the comment block at the top of this file
  awk 'NR > 2 && /^#/ { sub(/^# ?/, ""); print; next } NR > 2 { exit }' "$0"
  exit 1
}

# ---- rename ----

# Replaces the current project name (package.json "name") in every project
# file, so a new project can start from this base
rename_project() {
  local new="$1" current files file tmp mode

  [[ "$new" =~ ^[a-z][a-z0-9-]*[a-z0-9]$ ]] ||
    fail "Invalid name \"$new\": use lowercase letters, numbers and hyphens (e.g. orders-service)"

  current="$(sed -n 's/^  "name": "\(.*\)",$/\1/p' package.json | head -n 1)"
  [ -n "$current" ] || fail "Could not read the current name from package.json"
  [ "$new" != "$current" ] || fail "The project is already named \"$new\""

  if command -v docker >/dev/null 2>&1 &&
    docker ps --format '{{.Names}}' 2>/dev/null | grep -q "^$current-"; then
    fail "The containers of \"$current\" are running. Stop them first: $SETUP_CMD stop"
  fi

  info "Renaming \"$current\" to \"$new\""

  # find + grep instead of "grep -r --exclude-dir", which the busybox grep of
  # the setup container does not support
  files="$(find . \( -path ./node_modules -o -path ./.git -o -path ./dist \
    -o -path ./coverage -o -path ./logs \) -prune \
    -o -type f -exec grep -lF -- "$current" {} + || true)"
  [ -n "$files" ] || fail "No file contains the name \"$current\""

  while IFS= read -r file; do
    [ -n "$file" ] || continue
    # writes a new file instead of editing in place: this script is one of them
    mode="$(stat -c '%a' "$file" 2>/dev/null || stat -f '%Lp' "$file")"
    tmp="$(mktemp)"
    sed "s/$current/$new/g" "$file" >"$tmp"
    chmod "$mode" "$tmp"
    mv "$tmp" "$file"
    fix_ownership "$file"
    echo "  ${file#./}"
  done <<<"$files"

  success "Project renamed to \"$new\""
  echo
  echo "  Review the description, the author and the repository URL in"
  echo "  package.json, and the home page (views/index.hbs). Tokens issued with"
  echo "  the old name are no longer valid (JWT_ISSUER and JWT_AUDIENCE changed)."
  echo
}

if [ "$COMMAND" = "rename" ]; then
  [ -n "${2:-}" ] || usage
  # defined below; the rename does not depend on the environment
  RENAME_TO="$2"
  ENVIRONMENT="dev"
fi

# deploy and import work on production from this machine, with the
# development image; the second argument of import is the game
case "$COMMAND" in
  local | deploy) ENVIRONMENT="dev" ;;
  # the game, then the period (Dota 2 only); a period alone is of all games
  import)
    if [[ "${2:-}" =~ ^[0-9]+[hd]$ ]]; then
      [ -z "${3:-}" ] || fail "Use: ./setup.sh import [game] [period], the game first"
      IMPORT_GAME="all"
      IMPORT_PERIOD="$2"
    else
      [ -z "${4:-}" ] || fail "Use: ./setup.sh import [game] [period]"
      IMPORT_GAME="${2:-all}"
      IMPORT_PERIOD="${3:-}"
    fi
    ENVIRONMENT="dev"
    ;;
  # the game first, then the environment; "./setup.sh backfill prod" (no
  # game) and GAME=<game> still work
  backfill)
    case "${2:-}" in
      "" | dev | prod)
        [ -z "${3:-}" ] || fail "Use: ./setup.sh backfill [game] [dev|prod], the game first"
        BACKFILL_GAME="${GAME:-all}"
        ENVIRONMENT="${2:-dev}"
        ;;
      *)
        [ -z "${4:-}" ] || fail "Use: ./setup.sh backfill [game] [dev|prod]"
        BACKFILL_GAME="$2"
        ENVIRONMENT="${3:-dev}"
        ;;
    esac
    ;;
esac

case "$ENVIRONMENT" in
  dev) COMPOSE_FILE="docker-compose.dev.yml" ;;
  prod) COMPOSE_FILE="docker-compose.yml" ;;
  *) fail "Unknown environment \"$ENVIRONMENT\" (use dev or prod)" ;;
esac

# ---- requirements ----

check_requirements() {
  info "Checking requirements"

  command -v docker >/dev/null 2>&1 || fail "Docker is not installed: https://docs.docker.com/get-docker/"
  docker info >/dev/null 2>&1 || fail "Docker is not running. Start Docker and try again."
  command -v openssl >/dev/null 2>&1 ||
    fail "openssl is not installed. Install it or run the setup in a container (see the README)"

  success "Docker $(docker version --format '{{.Server.Version}}')"
}

compose() {
  if docker compose version >/dev/null 2>&1; then
    docker compose -f "$COMPOSE_FILE" "$@"
  elif command -v docker-compose >/dev/null 2>&1; then
    docker-compose -f "$COMPOSE_FILE" "$@"
  else
    fail "Docker Compose is not installed: https://docs.docker.com/compose/install/"
  fi
}

# ---- .env ----

# Reads a variable from .env, without quotes
# The value of a variable in .env (or in the file given)
get_env() {
  grep -E "^$1=" "${2:-.env}" 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d '"' || true
}

# Sets a variable in .env, replacing it when it already exists
set_env() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp)"
  KEY="$key" VALUE="$value" awk '
    BEGIN { done = 0 }
    $0 ~ "^" ENVIRON["KEY"] "=" { print ENVIRON["KEY"] "=\"" ENVIRON["VALUE"] "\""; done = 1; next }
    { print }
    END { if (!done) print ENVIRON["KEY"] "=\"" ENVIRON["VALUE"] "\"" }
  ' .env >"$tmp"
  mv "$tmp" .env
}

# Removes a variable from .env
unset_env() {
  local tmp
  tmp="$(mktemp)"
  grep -vE "^$1=" .env >"$tmp" || true
  mv "$tmp" .env
}

# Generates the RSA key pair that signs (private) and validates (public) the
# tokens, stored base64 encoded in .env
generate_jwt_keys() {
  local dir
  dir="$(mktemp -d)"
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$dir/private.pem" 2>/dev/null
  openssl pkey -in "$dir/private.pem" -pubout -out "$dir/public.pem"
  set_env JWT_PRIVATE_KEY "$(openssl base64 -A -in "$dir/private.pem")"
  set_env JWT_PUBLIC_KEY "$(openssl base64 -A -in "$dir/public.pem")"
  rm -rf "$dir"
}

# Sets the credentials of the postgres container and the DATABASE_URL used by
# the application. Keeps a password that already exists: the database volume
# is initialized with it
configure_database() {
  local user password database
  user="$(get_env POSTGRES_USER)"
  password="$(get_env POSTGRES_PASSWORD)"
  database="$(get_env POSTGRES_DB)"

  user="${user:-dota}"
  database="${database:-dota_metrics}"
  [ -n "$password" ] || password="$(openssl rand -hex 24)"

  set_env POSTGRES_USER "$user"
  set_env POSTGRES_PASSWORD "$password"
  set_env POSTGRES_DB "$database"
  set_env DATABASE_URL "postgresql://$user:$password@postgres:5432/$database"
  # starts the postgres service of docker-compose.yml (prod)
  set_env COMPOSE_PROFILES local-db
}

prepare_env() {
  if [ ! -f .env ]; then
    info "Creating .env from .env.example"
    cp .env.example .env
    generate_jwt_keys
    configure_database

    if [ "$ENVIRONMENT" = "prod" ]; then
      set_env APP_ENVIRONMENT production
      set_env SWAGGER false
      set_env LOG_LEVEL log
      # every page of the website reaches the API from the same address (the
      # website container), so the per IP limit must cover all of them
      set_env THROTTLE_LIMIT 1000
    fi

    fix_ownership .env
    success ".env created with a new JWT key pair and database password"
  else
    info "Using the existing .env"

    # .env files created before the RS256 keys were introduced
    if [ -z "$(get_env JWT_PRIVATE_KEY)" ]; then
      generate_jwt_keys
      unset_env JWT_KEY
      fix_ownership .env
      success "JWT key pair added to .env (JWT_KEY is no longer used)"
    fi

    # .env files created before the database was introduced
    if [ -z "$(get_env DATABASE_URL)" ]; then
      configure_database
      fix_ownership .env
      success "Database credentials added to .env"
    fi

    # .env files created before the local database became optional
    if get_env DATABASE_URL | grep -q '@postgres:' &&
      ! get_env COMPOSE_PROFILES | grep -q 'local-db'; then
      set_env COMPOSE_PROFILES local-db
      fix_ownership .env
      success "COMPOSE_PROFILES=local-db added to .env (local database)"
    fi
  fi

  if [ "$ENVIRONMENT" = "prod" ]; then
    local app_environment
    app_environment="$(get_env APP_ENVIRONMENT)"

    [ "$app_environment" = "production" ] ||
      warn "APP_ENVIRONMENT is \"$app_environment\"; set it to \"production\" to disable the demo users"

    [ -n "$(get_env CORS_ORIGINS)" ] ||
      warn "CORS_ORIGINS is empty, so any origin can call the API"

    if [ "$(get_env WORKER_ENABLED)" = "false" ] && [ -z "$(get_env INGESTION_TOKEN)" ]; then
      warn "WORKER_ENABLED is false and INGESTION_TOKEN is empty: no matches will be collected"
    fi
  fi
}

# ---- application ----

port() {
  local value
  value="$(get_env PORT)"
  echo "${value:-3000}"
}

# A game without the hyphen: the name of its containers and services
# (battlefield-6 -> battlefield6)
game_name() {
  echo "${1//-/}"
}

# The API container of a game
api_container() {
  echo "$PROJECT-$(game_name "$1")"
}

# The port of the API or of the site of a game on this machine
api_port() {
  if [ "$1" = "dota2" ]; then port; else get_env BATTLEFIELD6_PORT | grep . || echo 3010; fi
}

web_port() {
  if [ "$1" = "dota2" ]; then
    get_env WEB_PORT | grep . || echo 3002
  else
    get_env BATTLEFIELD6_WEB_PORT | grep . || echo 3003
  fi
}

# Checks /health from inside the app container, so it also works when this
# script runs in the setup container (where localhost is not the host)
is_healthy() {
  docker exec "$1" node -e "
    fetch('http://localhost:$(port)/health')
      .then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))
  " >/dev/null 2>&1
}

wait_until_healthy() {
  local game container elapsed

  for game in $GAMES; do
    container="$(api_container "$game")"
    elapsed=0
    info "Waiting for the API of $game at http://localhost:$(api_port "$game")/health"
    until is_healthy "$container"; do
      if [ "$elapsed" -ge "$HEALTH_TIMEOUT" ]; then
        warn "The API of $game did not respond after ${HEALTH_TIMEOUT}s. Last logs:"
        compose logs --tail 40 "api-$(game_name "$game")"
        fail "Startup failed"
      fi

      if ! docker ps --format '{{.Names}}' | grep -qx "$container"; then
        warn "The container $container stopped. Last logs:"
        compose logs --tail 40 "api-$(game_name "$game")"
        fail "Startup failed"
      fi

      sleep 3
      elapsed=$((elapsed + 3))
    done
  done

  success "Application is up"
}

print_urls() {
  local game base

  for game in $GAMES; do
    base="http://localhost:$(api_port "$game")"
    echo
    echo "  $game"
    echo "    Site:    http://localhost:$(web_port "$game")"
    echo "    API:     $base"
    echo "    Health:  $base/health"
    [ "$(get_env SWAGGER)" = "true" ] && echo "    Swagger: $base/doc"
  done
  echo
  if [ "$ENVIRONMENT" = "dev" ]; then
    echo "  Debug:    localhost:$(get_env DEBUG_PORT | grep . || echo 9229) (dota2), localhost:$(get_env BATTLEFIELD6_DEBUG_PORT | grep . || echo 9230) (battlefield-6)"
    echo "  Postgres: localhost:$(get_env POSTGRES_PORT | grep . || echo 5432)"
  fi
  echo
  echo "  Logs:    $SETUP_CMD logs $ENVIRONMENT"
  echo "  Stop:    $SETUP_CMD stop $ENVIRONMENT"
  echo
}

# Applies the pending migrations (dev only: the production container applies
# them when it starts, see docker/Dockerfile)
run_migrations() {
  info "Applying database migrations"
  docker exec "$CONTAINER" npx prisma migrate deploy >/dev/null
  success "Database is up to date"
}

# Copies the container's node_modules to the project folder, so the editor
# can resolve the dependencies (dev only)
copy_node_modules() {
  info "Copying node_modules from the container to the project folder"
  mkdir -p node_modules
  docker cp "$CONTAINER:/var/www/html/node_modules/." ./node_modules >/dev/null
  mkdir -p web/node_modules
  docker cp "$PROJECT-web-dota2:/app/node_modules/." ./web/node_modules >/dev/null
  fix_ownership node_modules web/node_modules
  success "node_modules copied"
}

# The setup container runs as root: give the files it creates back to the
# owner of the project folder (matters on Linux hosts)
fix_ownership() {
  if [ -f /.dockerenv ] && [ "$(id -u)" = "0" ]; then
    chown -R "$(stat -c '%u:%g' .)" "$@" 2>/dev/null || true
  fi
}

install() {
  check_requirements
  prepare_env

  info "Building and starting the $ENVIRONMENT environment"
  # -V recreates the node_modules volume so new dependencies are picked up
  compose up -d --build --remove-orphans -V

  wait_until_healthy
  if [ "$ENVIRONMENT" = "dev" ]; then
    run_migrations
    copy_node_modules
  fi
  print_urls
}

start() {
  check_requirements
  [ -f .env ] || fail ".env not found. Run: $SETUP_CMD install $ENVIRONMENT"

  info "Starting the $ENVIRONMENT environment"
  compose up -d
  wait_until_healthy
  [ "$ENVIRONMENT" = "dev" ] && run_migrations
  print_urls
}

# ---- metabase (development) ----

# Credentials of the Metabase admin and of its read-only database user
configure_metabase() {
  [ -n "$(get_env METABASE_ADMIN_EMAIL)" ] ||
    set_env METABASE_ADMIN_EMAIL "admin@dota-metrics.local"
  [ -n "$(get_env METABASE_ADMIN_PASSWORD)" ] ||
    set_env METABASE_ADMIN_PASSWORD "$(openssl rand -hex 16)"
  [ -n "$(get_env METABASE_READER_PASSWORD)" ] ||
    set_env METABASE_READER_PASSWORD "$(openssl rand -hex 24)"
  fix_ownership .env
}

# Creates the "metabase" database (Metabase's own data) and the read-only
# user that Metabase uses to query the application tables, including the
# tables created by future migrations
prepare_metabase_database() {
  docker exec -i "$PROJECT-postgres" sh -c \
    'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v reader_password="$1"' \
    sh "$(get_env METABASE_READER_PASSWORD)" <<'SQL'
SELECT 'CREATE DATABASE metabase'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'metabase') \gexec
SELECT 'CREATE ROLE metabase_reader LOGIN'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'metabase_reader') \gexec
ALTER ROLE metabase_reader PASSWORD :'reader_password';
GRANT USAGE ON SCHEMA public TO metabase_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO metabase_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO metabase_reader;
SQL
}

metabase() {
  [ "$ENVIRONMENT" = "dev" ] || fail "Metabase is only available in development"
  check_requirements
  [ -f .env ] || fail ".env not found. Run: $SETUP_CMD install dev"
  docker ps --format '{{.Names}}' | grep -qx "$CONTAINER" ||
    fail "The application is not running. Run: $SETUP_CMD start dev"

  configure_metabase
  info "Preparing the database for Metabase"
  prepare_metabase_database

  info "Starting Metabase (the first start takes about a minute)"
  compose --profile metabase up -d metabase

  info "Configuring Metabase"
  docker exec \
    -e METABASE_ADMIN_EMAIL="$(get_env METABASE_ADMIN_EMAIL)" \
    -e METABASE_ADMIN_PASSWORD="$(get_env METABASE_ADMIN_PASSWORD)" \
    -e METABASE_READER_PASSWORD="$(get_env METABASE_READER_PASSWORD)" \
    -e POSTGRES_DB="$(get_env POSTGRES_DB)" \
    "$CONTAINER" node docker/metabase-setup.mjs
  success "Metabase is up"

  echo
  echo "  Metabase: http://localhost:$(get_env METABASE_PORT | grep . || echo 3001)"
  echo "  Login:    $(get_env METABASE_ADMIN_EMAIL)"
  echo "  Password: METABASE_ADMIN_PASSWORD in .env"
  echo
}

# ---- backfill ----

# Variables of a collection run that backfill and import take from the shell,
# when set (docs/COMANDOS.md): the others come from the .env (backfill) or the
# .env.production (import)
RUN_VARS="INGESTION_MINUTES INGESTION_MAX_SECONDS DETAILS_PER_MINUTE
  BF6_MAX_SECONDS BF6_PLAYERS_PER_RUN BF6_SEED_NAMES_PER_RUN BF6_DICTIONARY_SCAN
  BF6_DISCOVER_SERVER_OWNERS"

# Stops before anything runs when a RUN_VARS value is not a number or a word
# (true/false): the values go into a command line. Runs in this shell, not in
# $(...), so the failure ends the script
check_run_vars() {
  local name
  for name in $RUN_VARS; do
    [ -z "${!name:-}" ] || [[ "${!name}" =~ ^[A-Za-z0-9._-]+$ ]] ||
      fail "Invalid value of $name: \"${!name}\""
  done
}

# The RUN_VARS set in the shell, as "NAME=value" lines (after check_run_vars)
run_vars() {
  local name
  for name in $RUN_VARS; do
    [ -z "${!name:-}" ] || echo "$name=${!name}"
  done
}

# Stops on a game that is not dota2, battlefield-6 or all
check_game() {
  case "$1" in
    all | dota2 | battlefield-6) ;;
    *) fail "Unknown game \"$1\" (use dota2, battlefield-6 or all)" ;;
  esac
}

# The games of all, dota2 or battlefield-6 (after check_game)
games_of() {
  if [ "$1" = "all" ]; then echo "$GAMES"; else echo "$1"; fi
}

# What a collection of the game is about to do; the settings come from the
# file given (.env or .env.production) unless set in the shell
collect_message() {
  if [ "$1" = "dota2" ]; then
    info "Collecting dota2 (1 to 4 minutes)"
  elif [ -n "${BF6_MAX_SECONDS:-}" ]; then
    info "Collecting battlefield-6 (up to $BF6_MAX_SECONDS s)"
  else
    info "Collecting battlefield-6 (up to BF6_MAX_SECONDS of $2, 55 minutes by default)"
  fi
}

# One collection run of each game chosen, in the running API container of the
# game, the same as the ingestion route (src/ingest.ts)
backfill() {
  local games game container assignment env_args=()
  check_game "$BACKFILL_GAME"
  games="$(games_of "$BACKFILL_GAME")"
  check_run_vars

  for game in $games; do
    container="$(api_container "$game")"
    docker ps --format '{{.Names}}' | grep -qx "$container" ||
      fail "The API of $game is not running. Run: $SETUP_CMD start $ENVIRONMENT"
  done

  for assignment in $(run_vars); do
    env_args+=(-e "$assignment")
    info "$assignment"
  done

  for game in $games; do
    container="$(api_container "$game")"
    collect_message "$game" .env
    # the program of the collection server (src/ingest.ts); the empty array
    # expansion is safe in the bash 3 of macOS
    docker exec ${env_args[@]+"${env_args[@]}"} -e INGESTION_GAME="$game" \
      "$container" node dist/ingest.js ||
      fail "The collection of $game failed"
    success "Collection of $game finished"
  done
}

# ---- local, deploy and import ----

# Starts the app here, installing it the first time
local_app() {
  if [ -f .env ]; then start; else install; fi
}

# Asks before touching production; anything but "s" or "y" stops
confirm() {
  local answer
  printf '\033[33m?\033[0m %s [s/N] ' "$1"
  read -r answer
  case "$answer" in
    s | S | y | Y) ;;
    *) fail "Cancelled" ;;
  esac
}

require_production_env() {
  [ -f .env.production ] ||
    fail ".env.production not found: it holds the production settings (docs/CLOUD-RUN.md)"
}

# Runs a command in a one-off container of the development image with the
# variables of .env.production: the production database, SITE_URL...
with_production_env() {
  compose run --rm --no-deps api-dota2 sh -c "set -a; . ./.env.production; set +a; $1"
}

# Applies the pending migrations on the production database
production_migrations() {
  info "Applying the migrations on the production database"
  with_production_env 'npx prisma migrate deploy'
  success "Production database is up to date"
}

# The production value of a variable
production_env() {
  get_env "$1" .env.production
}

# Address of a Cloud Run service of the project
run_url() {
  echo "https://$1-56065436086.us-east1.run.app"
}

# The steps of docs/CLOUD-RUN.md: images in Cloud Build, migrations from here
# (there are no Cloud Run jobs), then the API and the site of each game
deploy() {
  check_requirements
  require_production_env
  command -v gcloud >/dev/null 2>&1 || fail "gcloud is not installed: https://cloud.google.com/sdk/docs/install"
  gcloud auth print-access-token >/dev/null 2>&1 || fail "gcloud is not logged in. Run: gcloud auth login"

  local tag images secrets env game name api web game_secrets
  tag="$(git rev-parse --short HEAD)"
  images="us-east1-docker.pkg.dev/game-meta/dota-metrics"
  secrets="DATABASE_URL=DATABASE_URL:latest,DIRECT_URL=DIRECT_URL:latest,JWT_PRIVATE_KEY=JWT_PRIVATE_KEY:latest,INGESTION_TOKEN=INGESTION_TOKEN:latest"
  env="APP_ENVIRONMENT=production,THROTTLE_LIMIT=1000"
  env="$env,JWT_PUBLIC_KEY=$(production_env JWT_PUBLIC_KEY)"
  env="$env,DATABASE_CA_CERT=$(production_env DATABASE_CA_CERT)"

  # Cloud Build gets the folder as it is, uncommitted changes included
  if [ -n "$(git status --porcelain)" ]; then
    warn "There are uncommitted changes: they go to production too, under the tag $tag of the last commit"
  fi
  confirm "Publish $tag (the API and the site of each game) in production?"

  info "Building the images in Cloud Build (about 5 minutes)"
  gcloud builds submit --config docker/cloudbuild.yaml \
    --substitutions "_API_IMAGE=$images/api:$tag,_WEB_IMAGE=$images/web:$tag,_GIT_SHA=$tag"

  production_migrations

  # the same images for every game, with the game in GAME
  for game in $GAMES; do
    name="$(game_name "$game")"
    api="$PROJECT-api-$name"
    web="$PROJECT-web-$name"
    # the STRATZ token only where Dota 2 runs
    game_secrets="$secrets"
    [ "$game" = "dota2" ] && game_secrets="$game_secrets,STRATZ_API_TOKEN=STRATZ_API_TOKEN:latest"

    info "Publishing the API of $game"
    # INGESTION_RUN_ENABLED=false: the collection routes start nothing there
    gcloud run deploy "$api" --image "$images/api:$tag" \
      --command node --args dist/main.js --allow-unauthenticated --max-instances 2 \
      --set-env-vars "$env,GAME=$game,SITE_URL=$(run_url "$web"),INGESTION_RUN_ENABLED=false" \
      --set-secrets "$game_secrets"

    info "Publishing the site of $game"
    gcloud run deploy "$web" --image "$images/web:$tag" \
      --allow-unauthenticated --max-instances 1 \
      --set-env-vars "HOSTNAME=0.0.0.0,GAME=$game,API_URL=$(run_url "$api")" \
      --set-secrets INGESTION_TOKEN=INGESTION_TOKEN:latest
  done

  success "Published $tag"
  echo
  for game in $GAMES; do
    name="$(game_name "$game")"
    echo "  $game"
    echo "    Site: $(run_url "$PROJECT-web-$name")"
    echo "    API:  $(run_url "$PROJECT-api-$name")/health"
  done
  echo
}

# The days of a period of the import: "36h" -> 2 (hours rounded up to days),
# "3d" -> 3; from 1 to 14 days. The same rule as periodDays of
# src/dota2/ingestion/ingestion-run.schemas.ts, checked here before anything
# runs
period_days() {
  local value="${1%[hd]}" unit="${1: -1}" days
  [[ "$1" =~ ^[0-9]+[hd]$ ]] ||
    fail "Invalid period \"$1\": use hours or days, e.g. 36h or 3d"
  if [ "$unit" = "h" ]; then days=$(((10#$value + 23) / 24)); else days=$((10#$value)); fi
  [ "$days" -ge 1 ] && [ "$days" -le 14 ] ||
    fail "Invalid period \"$1\": from 1h to 14d (336h)"
  echo "$days"
}

# Updates the production data from here: the migrations (which also bring
# data, such as the Battlefield 6 builds), then one collection of each game,
# the same program as the collection server (src/ingest.ts). Each collection
# clears the cache of the production site of its game at the end.
import_data() {
  check_requirements
  require_production_env

  local games
  check_game "$IMPORT_GAME"
  games="$(games_of "$IMPORT_GAME")"
  check_run_vars

  # the period: days of the STRATZ data of Dota 2 fetched again (STRATZ_DAYS)
  local stratz_days=""
  if [ -n "$IMPORT_PERIOD" ]; then
    stratz_days="$(period_days "$IMPORT_PERIOD")" || exit 1
    [ "$IMPORT_GAME" != "battlefield-6" ] ||
      fail "The period is of Dota 2 only: run ./setup.sh import battlefield-6 without it"
    info "Dota 2: the last $stratz_days complete days of STRATZ (period $IMPORT_PERIOD); days older than 14 are deleted"
  fi

  # the RUN_VARS of the shell, before the command: over the .env.production
  local game assignment prefix=""
  for assignment in $(run_vars); do
    prefix="$prefix$assignment "
    info "$assignment"
  done
  confirm "Update the production data ($games) from this machine?"

  production_migrations

  # each one-off container has a dist of its own (a volume of the service), so
  # every collection builds the program in its container first;
  # nest-cli.dev.json keeps the folder, which as a volume cannot be removed
  local build='npx prisma generate >/dev/null && npx nest build --config nest-cli.dev.json >/dev/null'

  local game_vars
  for game in $games; do
    info "Building the collection program"
    collect_message "$game" .env.production
    # the site of the game (as deploy publishes it), and the period of Dota 2
    game_vars="SITE_URL=$(run_url "$PROJECT-web-$(game_name "$game")") "
    [ "$game" = "dota2" ] && [ -n "$stratz_days" ] &&
      game_vars="${game_vars}STRATZ_DAYS=$stratz_days "
    with_production_env "$build && ${prefix}${game_vars}INGESTION_GAME=$game node dist/ingest.js" ||
      fail "The collection of $game failed"
    success "Collection of $game finished"
  done
}

case "$COMMAND" in
  local) local_app ;;
  deploy) deploy ;;
  import) import_data ;;
  rename) rename_project "$RENAME_TO" ;;
  install) install ;;
  start) start ;;
  # the profile also stops Metabase when it is running
  stop) compose --profile metabase down ;;
  restart)
    compose restart
    wait_until_healthy
    ;;
  logs) compose logs -f ;;
  status)
    compose ps
    for game in $GAMES; do
      docker exec "$(api_container "$game")" pm2 status 2>/dev/null || true
    done
    ;;
  metabase) metabase ;;
  backfill) backfill ;;
  *) usage ;;
esac
