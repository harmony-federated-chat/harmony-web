#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Harmony contributors
# SPDX-License-Identifier: Apache-2.0 OR MIT
#
# End-to-end test of the web app in a real browser (Chromium, Playwright's container image)
# against a local stack from the harmony repository: the server, PostgreSQL and Pocket ID, as in
# its scripts/wasm-smoke.sh. The app is built with the harmony-wasm package and served by the
# server itself, from its own origin, because the sign-in's redirect URI must be the server's
# public URL. Users sign in at Pocket ID with one-time access tokens instead of a passkey; the
# test (e2e/chat.spec.ts) asks Pocket ID's API for them.
#
#   scripts/e2e.sh [playwright args]   (npm run test:e2e), e.g. scripts/e2e.sh e2e/chat.spec.ts -g "sign-in"
#
# HARMONY_CORE_DIR (default ../harmony) is the harmony checkout. E2E_KEEP=1 leaves the stack
# running; E2E_SKIP_WASM=1 uses the package already in src/lib/wasm. Everything runs in
# containers: podman (or `distrobox-host-exec podman` inside a toolbox).

set -euo pipefail

cd "$(dirname "$0")/.."
web=$PWD
core=$(cd "${HARMONY_CORE_DIR:-../harmony}" && pwd)
if [ -z "${PODMAN:-}" ]; then
    if command -v podman >/dev/null 2>&1; then PODMAN=podman; else PODMAN="distrobox-host-exec podman"; fi
fi
COMPOSE=${COMPOSE:-$PODMAN compose}
HARMONY_PORT=${E2E_HARMONY_PORT:-20020}
POCKET_ID_PORT=${E2E_POCKET_ID_PORT:-20021}
VOICE_PORT=${E2E_VOICE_PORT:-20022}
# One tag per place of a build queue (HARMONY_CACHE), never one per branch: nothing removes them.
IMAGE=localhost/harmony-server:web-e2e${HARMONY_CACHE:+-${HARMONY_CACHE#harmony-}}
PROJECT=${E2E_PROJECT:-harmony-web-e2e}
NODE_IMAGE=${NODE_IMAGE:-docker.io/library/node:26-bookworm-slim}
PW_VERSION=$(sed -n 's/.*"@playwright\/test": "\([0-9.]*\)".*/\1/p' package.json)
PW_IMAGE=${PW_IMAGE:-mcr.microsoft.com/playwright:v$PW_VERSION-noble}
TIMEOUT=${E2E_TIMEOUT:-300}
work=$(mktemp -d)

node_run() {
    $PODMAN run --rm -v "$web":/app:Z -v harmony-web-npm:/root/.npm -w /app "$@"
}

# The app with the client library.
if [ -z "${E2E_SKIP_WASM:-}" ]; then
    make -C "$core" wasm-pkg PODMAN="$PODMAN" >/dev/null
    rm -rf src/lib/wasm && mkdir -p src/lib/wasm
    cp -r "$core/crates/harmony-wasm/pkg/." src/lib/wasm/
    # The code highlighter, a module of its own that the app fetches on the first code block.
    rm -rf src/lib/wasm-highlight && mkdir -p src/lib/wasm-highlight
    cp -r "$core/crates/harmony-highlight-wasm/pkg/." src/lib/wasm-highlight/
    # The SFrame module of the voice media transform worker.
    rm -rf src/lib/wasm-sframe && mkdir -p src/lib/wasm-sframe
    cp -r "$core/crates/harmony-sframe-wasm/pkg/." src/lib/wasm-sframe/
    # The reader of the service worker, for the content of push notifications.
    rm -rf src/lib/wasm-push && mkdir -p src/lib/wasm-push
    cp -r "$core/crates/harmony-push-wasm/pkg/." src/lib/wasm-push/
fi
[ -f src/lib/wasm/harmony_wasm.js ] || { echo "no harmony-wasm package in src/lib/wasm" >&2; exit 1; }
[ -f src/lib/wasm-sframe/harmony_sframe_wasm.js ] || { echo "no harmony-sframe-wasm package in src/lib/wasm-sframe" >&2; exit 1; }
[ -f src/lib/wasm-highlight/harmony_highlight_wasm.js ] || { echo "no harmony-highlight-wasm package in src/lib/wasm-highlight" >&2; exit 1; }
[ -f src/lib/wasm-push/harmony_push_wasm.js ] || { echo "no harmony-push-wasm package in src/lib/wasm-push" >&2; exit 1; }
node_run "$NODE_IMAGE" sh -ec 'npm ci --no-audit --no-fund --silent; npm run build >/dev/null'
echo "ok: the app is built with harmony-wasm"

envfile=$work/env
cat > "$envfile" <<EOT
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POCKET_ID_ENCRYPTION_KEY=$(openssl rand -base64 32)
POCKET_ID_API_KEY=$(openssl rand -hex 32)
ADMIN_EMAIL=admin@example.org
HARMONY_PORT=$HARMONY_PORT
POCKET_ID_PORT=$POCKET_ID_PORT
HARMONY_VOICE_MEDIA_PORT=$VOICE_PORT
POCKET_ID_APP_URL=http://localhost:$POCKET_ID_PORT
HARMONY_REQUIRE_PASSKEY=false
EOT
# The server serves this build/ (the image's own web client is replaced).
cat > "$work/override.yaml" <<EOT
services:
  harmony:
    image: $IMAGE
    # The build directory is also mounted, relabelled, into the build and test containers.
    security_opt:
      - label=disable
    volumes:
      - $web/build:/usr/share/harmony/web:ro
  # The tests sign in a dozen browsers a minute with one-time tokens, from one address: Pocket ID's
  # rate limit answers 429 to the redeem call of later sign-ins (the voice tests, run last).
  pocket-id:
    environment:
      DISABLE_RATE_LIMITING: "true"
EOT
compose() { $COMPOSE -p "$PROJECT" -f "$core/compose.yaml" -f "$work/override.yaml" --env-file "$envfile" "$@"; }

cleanup() {
    status=$?
    [ "$status" -ne 0 ] && { echo "e2e failed; server logs follow" >&2; compose logs --tail 30 harmony >&2 || true; }
    if [ -z "${E2E_KEEP:-}" ]; then
        compose down -v --remove-orphans >/dev/null 2>&1 || true
    else
        echo "E2E_KEEP set: stack $PROJECT left running at http://localhost:$HARMONY_PORT" >&2
    fi
    rm -rf "$work"
    exit "$status"
}
trap cleanup EXIT

base=http://localhost:$HARMONY_PORT
api_key=$(sed -n 's/^POCKET_ID_API_KEY=//p' "$envfile")
fetch() { curl -fsS --max-time 5 "$1"; }
json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }
pid_post() { curl -fsS --max-time 10 -X "$1" -H "Content-Type: application/json" -H "X-API-KEY: $api_key" -d "$3" "http://localhost:$POCKET_ID_PORT/api/$2"; }
pid_api() { curl -fsS --max-time 5 -H "X-API-KEY: $api_key" "http://localhost:$POCKET_ID_PORT/api/$1"; }

ready() {
    until [ "$(fetch "$base/readyz" 2>/dev/null || true)" = ready ]; do
        [ "$SECONDS" -ge "$deadline" ] && { echo "harmony did not become ready" >&2; exit 1; }; sleep 2
    done
}

compose down -v --remove-orphans >/dev/null 2>&1 || true
# podman-compose cannot pass the web client as a build context, so the image is built here.
PODMAN="$PODMAN" "$core/scripts/server-image.sh" $IMAGE "$web" -q >/dev/null
compose up -d
deadline=$((SECONDS + TIMEOUT))
ready
until compose logs harmony 2>&1 | grep -q "identity provider setup done"; do
    [ "$SECONDS" -ge "$deadline" ] && { echo "harmony did not set Pocket ID up" >&2; exit 1; }; sleep 2
done
echo "ok: the stack is up"

# Pocket ID users, synced to Harmony as actors.
provider=$(pid_api oidc/clients/harmony/scim-service-provider | json "d['id']")
user() { # name [admin] -> Pocket ID user id; with a second argument a Pocket ID administrator
    local isadmin=false; [ -n "${2:-}" ] && isadmin=true
    pid_post POST users "{\"username\":\"$1\",\"email\":\"$1@example.org\",\"emailVerified\":true,\"firstName\":\"$1\",\"lastName\":\"Test\",\"displayName\":\"$1 Test\",\"isAdmin\":$isadmin}" | json "d['id']"
}
# Each becomes NAME_ID for the tests (e2e/helpers.ts).
names="alice bob carol dave erin frank grace heidi ivan judy niaj kate leo mia noah oscar pia quinn ruby sam tina uma victor wendy xena yara zoe vera walt
    amy ben cleo dan eva finn gina hugo iris jack kira lars maya nils olga paul sven pavel tess hana nora omar rosa ulla rolf dora emil frida wilma xaver abel birk cora edda falk gwen hal ines joan kim lou mona nick tove ylva yngve zed tuva truls sigrid runa stig odin pelle pernille rita otto"
ids=() vars=()
for name in $names; do
    id=$(user "$name")
    ids+=("$id") vars+=("${name^^}_ID=$id")
done
# A Pocket ID administrator is a server administrator of Harmony.
id=$(user ops admin)
ids+=("$id") vars+=("ADMIN_ID=$id")
# One sync for all of them.
curl -fsS --max-time 60 -X POST -H "X-API-KEY: $api_key" "http://localhost:$POCKET_ID_PORT/api/scim/service-provider/$provider/sync" >/dev/null
list=$(printf "'%s'," "${ids[@]}")
wait=$((SECONDS + 60))
until compose exec -T postgres psql -U harmony -d harmony -tA -c "SELECT count(*) FROM actors WHERE external_id IN (${list%,}) AND active" | grep -qx "${#ids[@]}"; do
    [ "$SECONDS" -ge "$wait" ] && { echo "not every user has an actor" >&2; exit 1; }; sleep 1
done
echo "ok: the users exist"

[ -n "${E2E_STACK_ONLY:-}" ] && { echo "HARMONY_URL=$base POCKET_ID_URL=http://localhost:$POCKET_ID_PORT POCKET_ID_API_KEY=$api_key ${vars[*]}"; E2E_KEEP=1; exit 0; }

playwright() {
    $PODMAN run --rm --network host --ipc host --security-opt label=disable -v "$web":/app -w /app \
        -e HARMONY_URL="$base" -e POCKET_ID_URL="http://localhost:$POCKET_ID_PORT" -e POCKET_ID_API_KEY="$api_key" \
        "${vars[@]/#/--env=}" -e CI=1 -e E2E_WORKERS \
        "$PW_IMAGE" npx playwright test ${E2E_ARGS:-} "$@"
}
# The voice and camera tests (the media project) after the others, not beside them; both run when
# one fails.
failed=0
for project in chromium media; do
    playwright --project=$project --pass-with-no-tests "$@" || failed=1
done
# The other tests' sign-ins have no passkeys, so only the server of the passkey test requires one.
sed -i 's/^HARMONY_REQUIRE_PASSKEY=false$/HARMONY_REQUIRE_PASSKEY=true/' "$envfile"
compose up -d --force-recreate --no-deps harmony
deadline=$((SECONDS + TIMEOUT))
ready
playwright --project=passkey --pass-with-no-tests "$@" || failed=1
[ "$failed" -eq 0 ]
echo "e2e test passed"
