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
IMAGE=${E2E_IMAGE:-localhost/harmony-server:web-e2e}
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
fi
[ -f src/lib/wasm/harmony_wasm.js ] || { echo "no harmony-wasm package in src/lib/wasm" >&2; exit 1; }
[ -f src/lib/wasm-sframe/harmony_sframe_wasm.js ] || { echo "no harmony-sframe-wasm package in src/lib/wasm-sframe" >&2; exit 1; }
[ -f src/lib/wasm-highlight/harmony_highlight_wasm.js ] || { echo "no harmony-highlight-wasm package in src/lib/wasm-highlight" >&2; exit 1; }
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

compose down -v --remove-orphans >/dev/null 2>&1 || true
# podman-compose cannot pass the web client as a build context, so the image is built here.
$PODMAN build -q --format docker --build-context websrc="$web" \
    -t $IMAGE -f "$core/Containerfile" "$core" >/dev/null
compose up -d
deadline=$((SECONDS + TIMEOUT))
until [ "$(fetch "$base/readyz" 2>/dev/null || true)" = ready ]; do
    [ "$SECONDS" -ge "$deadline" ] && { echo "harmony did not become ready" >&2; exit 1; }; sleep 2
done
until compose logs harmony 2>&1 | grep -q "identity provider setup done"; do
    [ "$SECONDS" -ge "$deadline" ] && { echo "harmony did not set Pocket ID up" >&2; exit 1; }; sleep 2
done
echo "ok: the stack is up"

# Pocket ID users, synced to Harmony as actors.
provider=$(pid_api oidc/clients/harmony/scim-service-provider | json "d['id']")
user() { # name [admin] -> Pocket ID user id; with a second argument a Pocket ID administrator
    local isadmin=false; [ -n "${2:-}" ] && isadmin=true
    local id wait
    id=$(pid_post POST users "{\"username\":\"$1\",\"email\":\"$1@example.org\",\"emailVerified\":true,\"firstName\":\"$1\",\"lastName\":\"Test\",\"displayName\":\"$1 Test\",\"isAdmin\":$isadmin}" | json "d['id']")
    curl -fsS --max-time 60 -X POST -H "X-API-KEY: $api_key" "http://localhost:$POCKET_ID_PORT/api/scim/service-provider/$provider/sync" >/dev/null
    wait=$((SECONDS + 60))
    until compose exec -T postgres psql -U harmony -d harmony -tA -c "SELECT count(*) FROM actors WHERE external_id = '$id' AND active" | grep -q '^1$'; do
        [ "$SECONDS" -ge "$wait" ] && { echo "no actor for $1" >&2; exit 1; }; sleep 2
    done
    echo "$id"
}
alice=$(user alice)
bob=$(user bob)
carol=$(user carol)
dave=$(user dave)
erin=$(user erin)
frank=$(user frank)
grace=$(user grace)
heidi=$(user heidi)
ivan=$(user ivan)
judy=$(user judy)
niaj=$(user niaj)
kate=$(user kate)
leo=$(user leo)
mia=$(user mia)
noah=$(user noah)
oscar=$(user oscar)
pia=$(user pia)
quinn=$(user quinn)
ruby=$(user ruby)
sam=$(user sam)
tina=$(user tina)
uma=$(user uma)
victor=$(user victor)
wendy=$(user wendy)
xena=$(user xena)
yara=$(user yara)
zoe=$(user zoe)
vera=$(user vera)
walt=$(user walt)
# A Pocket ID administrator is a server administrator of Harmony.
admin=$(user ops admin)
echo "ok: the users exist"

[ -n "${E2E_STACK_ONLY:-}" ] && { echo "HARMONY_URL=$base POCKET_ID_URL=http://localhost:$POCKET_ID_PORT POCKET_ID_API_KEY=$api_key ALICE_ID=$alice BOB_ID=$bob CAROL_ID=$carol DAVE_ID=$dave ERIN_ID=$erin FRANK_ID=$frank GRACE_ID=$grace HEIDI_ID=$heidi IVAN_ID=$ivan JUDY_ID=$judy NIAJ_ID=$niaj KATE_ID=$kate LEO_ID=$leo MIA_ID=$mia NOAH_ID=$noah OSCAR_ID=$oscar PIA_ID=$pia QUINN_ID=$quinn RUBY_ID=$ruby SAM_ID=$sam TINA_ID=$tina UMA_ID=$uma VICTOR_ID=$victor WENDY_ID=$wendy XENA_ID=$xena YARA_ID=$yara ZOE_ID=$zoe VERA_ID=$vera WALT_ID=$walt ADMIN_ID=$admin"; E2E_KEEP=1; exit 0; }

$PODMAN run --rm --network host --ipc host --security-opt label=disable -v "$web":/app -w /app \
    -e HARMONY_URL="$base" -e POCKET_ID_URL="http://localhost:$POCKET_ID_PORT" -e POCKET_ID_API_KEY="$api_key" \
    -e ALICE_ID="$alice" -e BOB_ID="$bob" -e CAROL_ID="$carol" -e DAVE_ID="$dave" -e ERIN_ID="$erin" -e FRANK_ID="$frank" -e GRACE_ID="$grace" -e HEIDI_ID="$heidi" -e IVAN_ID="$ivan" -e JUDY_ID="$judy" -e NIAJ_ID="$niaj" -e KATE_ID="$kate" -e LEO_ID="$leo" -e MIA_ID="$mia" -e NOAH_ID="$noah" -e OSCAR_ID="$oscar" -e PIA_ID="$pia" -e QUINN_ID="$quinn" -e RUBY_ID="$ruby" -e SAM_ID="$sam" -e TINA_ID="$tina" -e UMA_ID="$uma" -e VICTOR_ID="$victor" -e WENDY_ID="$wendy" -e XENA_ID="$xena" -e YARA_ID="$yara" -e ZOE_ID="$zoe" -e VERA_ID="$vera" -e WALT_ID="$walt" -e ADMIN_ID="$admin" -e CI=1 \
    "$PW_IMAGE" npx playwright test ${E2E_ARGS:-} "$@"
echo "e2e test passed"
