#!/usr/bin/env bash
#
# Deploys the production environment to Google Cloud Run, behind Firebase
# Hosting (see docs/FIREBASE.md): builds the images (Cloud Build), stores the
# secrets (Secret Manager), applies the migrations (a Cloud Run job) and
# deploys the API, the website and Hosting. Run it again for each new version.
#
# Usage: ./docker/cloud-run-deploy.sh <firebase-project-id>
#
# Reads the settings from ENV_FILE (default .env.production). The database is
# external (DATABASE_URL, e.g. Supabase) and the matches are collected by
# POST /api/v1/ingestion/run, called by an external scheduler.
set -euo pipefail

PROJECT_ID="${1:-${PROJECT_ID:-}}"
# firebase.json uses the same region for the Hosting rewrite
REGION="${REGION:-us-east1}"
ENV_FILE="${ENV_FILE:-.env.production}"

API_SERVICE="dota-metrics-api"
WEB_SERVICE="dota-metrics-web"
MIGRATE_JOB="dota-metrics-migrate"
# the collection, started by GET /api/v1/ingestion/run
INGEST_JOB="dota-metrics-ingest"
REPOSITORY="dota-metrics"

# the app reads them from Secret Manager (STRATZ_API_TOKEN is optional)
SECRETS=(DATABASE_URL DIRECT_URL JWT_PRIVATE_KEY INGESTION_TOKEN STRATZ_API_TOKEN)
# docker-compose, PM2 and Metabase settings; PORT is set by Cloud Run
NOT_APP='^(PORT|WEB_PORT|DEBUG_PORT|WEB_CPU_LIMIT|WEB_MEMORY_LIMIT|CPU_LIMIT|MEMORY_LIMIT|PM2_INSTANCES|POSTGRES_.*|COMPOSE_PROFILES|WORKER_ENABLED|METABASE_.*)$'

info() { printf '\033[34m==>\033[0m %s\n' "$1"; }
success() { printf '\033[32m✔\033[0m %s\n' "$1"; }
fail() {
  printf '\033[31m✖\033[0m %s\n' "$1" >&2
  exit 1
}

[ -n "$PROJECT_ID" ] || fail "Usage: $0 <firebase-project-id>"
[ -f "$ENV_FILE" ] || fail "$ENV_FILE not found (see docs/FIREBASE.md)"
command -v gcloud >/dev/null 2>&1 || fail "Google Cloud CLI not installed: https://cloud.google.com/sdk/docs/install"
# runs it, not only finds it: an Intel build on an Apple Silicon Mac is found
# but fails with "Bad CPU type in executable"
firebase --version >/dev/null 2>&1 ||
  fail "Firebase CLI not working: install it with 'brew install firebase-cli' (see docs/FIREBASE.md)"
grep -q "\"region\": \"$REGION\"" firebase.json ||
  fail "firebase.json must use the region $REGION in the Hosting rewrite"
# the site in English and Spanish comes from the Translation API: a text
# changed in pt.json and not translated would go out in an old version
node --no-warnings web/scripts/translate.mts --check ||
  fail "Translations out of date: run 'npm --prefix web run i18n:translate' (needs Node 22.18 or later)"

get_env() {
  grep -E "^$1=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true
}

secret_id() { echo "dota-metrics-$(echo "$1" | tr '[:upper:]_' '[:lower:]-')"; }

gc() { gcloud --project "$PROJECT_ID" --quiet "$@"; }

[ -n "$(get_env DATABASE_URL)" ] || fail "DATABASE_URL is empty in $ENV_FILE"
[ -n "$(get_env JWT_PRIVATE_KEY)" ] || fail "JWT_PRIVATE_KEY is empty in $ENV_FILE"
[ -n "$(get_env INGESTION_TOKEN)" ] ||
  fail "INGESTION_TOKEN is empty in $ENV_FILE: without the worker, the route is the only collection"
case "$(get_env DATABASE_URL)" in
  *@postgres:*) fail "DATABASE_URL points to the docker-compose database; use the external one (e.g. Supabase)" ;;
esac

TAG="$(git rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)"
REGISTRY="$REGION-docker.pkg.dev/$PROJECT_ID/$REPOSITORY"
API_IMAGE="$REGISTRY/api:$TAG"
WEB_IMAGE="$REGISTRY/web:$TAG"

info "Enabling the Google Cloud services (first run only takes a minute)"
gc services enable run.googleapis.com artifactregistry.googleapis.com \
  cloudbuild.googleapis.com secretmanager.googleapis.com firebasehosting.googleapis.com

if ! gc artifacts repositories describe "$REPOSITORY" --location "$REGION" >/dev/null 2>&1; then
  info "Creating the image repository $REPOSITORY"
  gc artifacts repositories create "$REPOSITORY" --location "$REGION" \
    --repository-format docker --description "Dota Metrics images"
fi

info "Building the images in Cloud Build ($TAG)"
# right after the services are enabled, the permissions take a few minutes to
# reach Cloud Build (PERMISSION_DENIED): try again a few times
build_log="$(mktemp)"
for attempt in 1 2 3 4; do
  # tee shows the progress and keeps the output to look for the error
  if gc builds submit --config docker/cloudbuild.yaml \
    --substitutions "_API_IMAGE=$API_IMAGE,_WEB_IMAGE=$WEB_IMAGE,_GIT_SHA=$TAG" . 2>&1 |
    tee "$build_log"; then
    break
  fi
  if [ "$attempt" -lt 4 ] && grep -q PERMISSION_DENIED "$build_log"; then
    info "Cloud Build permissions not ready yet, trying again in 30 seconds"
    sleep 30
    continue
  fi
  rm -f "$build_log"
  fail "The build failed (see the logs above)"
done
rm -f "$build_log"
success "Images built"

info "Storing the secrets in Secret Manager"
runtime_account="$(gc projects describe "$PROJECT_ID" --format 'value(projectNumber)')-compute@developer.gserviceaccount.com"
secret_flags=()
for name in "${SECRETS[@]}"; do
  value="$(get_env "$name")"
  [ -n "$value" ] || continue
  id="$(secret_id "$name")"
  if ! gc secrets describe "$id" >/dev/null 2>&1; then
    gc secrets create "$id" --replication-policy automatic >/dev/null
  fi
  # a new version only when the value changed (each version is billed)
  if [ "$(gc secrets versions access latest --secret "$id" 2>/dev/null || true)" != "$value" ]; then
    printf '%s' "$value" | gc secrets versions add "$id" --data-file - >/dev/null
  fi
  gc secrets add-iam-policy-binding "$id" --member "serviceAccount:$runtime_account" \
    --role roles/secretmanager.secretAccessor >/dev/null
  secret_flags+=("$name=$id:latest")
done
SECRET_LIST="$(IFS=,; echo "${secret_flags[*]}")"
success "Secrets: ${secret_flags[*]%%=*}"

# the other settings of the app, as plain environment variables
env_file="$(mktemp)"
trap 'rm -f "$env_file"' EXIT
grep -E '^[A-Z_]+=' "$ENV_FILE" | cut -d= -f1 | sort -u | while read -r key; do
  [[ "$key" =~ $NOT_APP ]] && continue
  printf '%s\n' "${SECRETS[@]}" | grep -qx "$key" && continue
  value="$(get_env "$key")"
  [ -n "$value" ] || continue
  printf '%s: "%s"\n' "$key" "$(printf '%s' "$value" | sed 's/\\/\\\\/g; s/"/\\"/g')"
done >"$env_file"

info "Applying the database migrations"
gc run jobs deploy "$MIGRATE_JOB" --region "$REGION" --image "$API_IMAGE" \
  --command prisma --args migrate,deploy --max-retries 0 --task-timeout 600 \
  --env-vars-file "$env_file" --set-secrets "$SECRET_LIST"
gc run jobs execute "$MIGRATE_JOB" --region "$REGION" --wait

info "Deploying the collection job ($INGEST_JOB)"
# a run takes up to INGESTION_MAX_SECONDS; the task timeout leaves a margin.
# 1 GiB: the STRATZ sync (tens of thousands of rows) does not fit in 512 MiB
gc run jobs deploy "$INGEST_JOB" --region "$REGION" --image "$API_IMAGE" \
  --command node --args dist/ingest.js --max-retries 0 --task-timeout 900 \
  --cpu 1 --memory 1Gi \
  --env-vars-file "$env_file" --set-secrets "$SECRET_LIST"
# the API starts it (with the minutes as an override of the environment)
gc run jobs add-iam-policy-binding "$INGEST_JOB" --region "$REGION" \
  --member "serviceAccount:$runtime_account" --role roles/run.developer >/dev/null

# the API answers the route at once and starts the job
api_env_file="$(mktemp)"
trap 'rm -f "$env_file" "$api_env_file"' EXIT
cp "$env_file" "$api_env_file"
printf 'INGESTION_JOB: "projects/%s/locations/%s/jobs/%s"\n' \
  "$PROJECT_ID" "$REGION" "$INGEST_JOB" >>"$api_env_file"

info "Deploying the API ($API_SERVICE)"
# without PM2: Cloud Run restarts the process and keeps the logs
gc run deploy "$API_SERVICE" --region "$REGION" --image "$API_IMAGE" \
  --command node --args dist/main.js \
  --allow-unauthenticated --cpu 1 --memory 512Mi --timeout 60 \
  --min-instances 0 --max-instances 2 \
  --env-vars-file "$api_env_file" --set-secrets "$SECRET_LIST"
API_URL="$(gc run services describe "$API_SERVICE" --region "$REGION" --format 'value(status.url)')"

info "Deploying the website ($WEB_SERVICE)"
gc run deploy "$WEB_SERVICE" --region "$REGION" --image "$WEB_IMAGE" \
  --allow-unauthenticated --cpu 1 --memory 512Mi \
  --min-instances 0 --max-instances 2 \
  --set-env-vars "API_URL=$API_URL,HOSTNAME=0.0.0.0"

info "Deploying Firebase Hosting"
firebase deploy --only hosting --project "$PROJECT_ID" --non-interactive

cat <<DONE

Production is up:

  Site:  https://$PROJECT_ID.web.app/meta
  API:   $API_URL/health

Collection (the scheduler, every 15 minutes; it answers at once):

  GET $API_URL/api/v1/ingestion/run?minutes=15
  GET $API_URL/api/v1/ingestion/status
  Authorization: Bearer <INGESTION_TOKEN>

DONE
