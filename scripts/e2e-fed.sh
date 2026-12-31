#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Harmony contributors
# SPDX-License-Identifier: Apache-2.0 OR MIT
#
# End-to-end test of the web app across two servers: the federation stacks of the harmony
# repository's scripts/fed.sh (a.localhost and b.localhost, each with PostgreSQL and Pocket ID, one
# proxy with a private test CA, a coturn both servers use for TURN), and Chromium in Playwright's
# container image. The tests (e2e-fed/*.spec.ts) sign users in at their own server's Pocket ID with
# one-time access tokens, as scripts/e2e.sh does.
#
#   scripts/e2e-fed.sh [playwright args]   (npm run test:e2e-fed), e.g. scripts/e2e-fed.sh -g "gateway"
#
# HARMONY_CORE_DIR (default ../harmony) is the harmony checkout (its scripts/fed.sh builds the
# server image with this checkout's web client). E2E_KEEP=1 leaves the stacks running.
# Environment: PODMAN, E2E_FED_PROJECT, E2E_FED_PORT (proxy), E2E_FED_PORTS
# (first of eight consecutive free ports: Pocket ID a, b, SFU a, b, TURN, relay range start).

set -euo pipefail

cd "$(dirname "$0")/.."
web=$PWD
core=$(cd "${HARMONY_CORE_DIR:-../harmony}" && pwd)
if [ -z "${PODMAN:-}" ]; then
    if command -v podman >/dev/null 2>&1; then PODMAN=podman; else PODMAN="distrobox-host-exec podman"; fi
fi
export PODMAN
NODE_IMAGE=${NODE_IMAGE:-docker.io/library/node:26-bookworm-slim}
PW_VERSION=$(sed -n 's/.*"@playwright\/test": "\([0-9.]*\)".*/\1/p' package.json)
PW_IMAGE=${PW_IMAGE:-mcr.microsoft.com/playwright:v$PW_VERSION-noble}
TIMEOUT=${E2E_TIMEOUT:-300}
PORT=${E2E_FED_PORT:-20060}
P=${E2E_FED_PORTS:-20061}
PA=$P PB=$((P + 1)) SA=$((P + 2)) SB=$((P + 3)) TP=$((P + 4)) RP=$((P + 5))
work=$(mktemp -d)
chmod 755 "$work"
TURN_SECRET=$(openssl rand -hex 16)

export FED_DIR=$work/fed FED_PROJECT=${E2E_FED_PROJECT:-harmony-web-e2e-fed}
# One tag per place of a build queue (HARMONY_CACHE), never one per branch: nothing removes them.
export FED_IMAGE=localhost/harmony-server:web-e2e-fed${HARMONY_CACHE:+-${HARMONY_CACHE#harmony-}}
export FED_HTTPS_PORT=$PORT POCKET_ID_A_PORT=$PA POCKET_ID_B_PORT=$PB FED_CACHE_TTL_SECS=3600
export FED_SFU_A_PORT=$SA FED_SFU_B_PORT=$SB
export FED_CREATION_FOREIGN=everyone FED_POCKET_NO_RATE_LIMIT=true
export FED_TURN_SECRET=$TURN_SECRET FED_TURN_PORT=$TP FED_TURN_MIN_PORT=$RP FED_TURN_MAX_PORT=$((RP + 30))
export FED_TURN_URLS="turn:127.0.0.1:$TP?transport=udp,turn:127.0.0.1:$TP?transport=tcp"
# Server b gets other TURN settings (another host name for the same coturn, another secret), so a
# test can tell whose credentials a client got: only a's work on the coturn.
export FED_TURN_SECRET_B=$(openssl rand -hex 16)
export FED_TURN_URLS_B="turn:localhost:$TP?transport=udp,turn:localhost:$TP?transport=tcp"
export FED_EXTRA_COMPOSE=$core/deploy/federation/coturn.yaml
export WEB_DIR=$web
fed() { "$core/scripts/fed.sh" "$@"; }

cleanup() {
    status=$?
    [ -n "${watcher:-}" ] && kill "$watcher" 2>/dev/null || true
    [ "$status" -ne 0 ] && { echo "e2e failed; server logs follow" >&2; fed logs --tail 30 harmony-a harmony-b coturn >&2 || true; }
    if [ -z "${E2E_KEEP:-}" ]; then
        fed destroy >/dev/null 2>&1 || true
    else
        echo "E2E_KEEP set: stacks $FED_PROJECT left running (https://a.localhost:$PORT), files in $work" >&2
    fi
    [ -n "${E2E_KEEP:-}" ] || rm -rf "$work"
    exit "$status"
}
trap cleanup EXIT

die() { echo "FAIL: $*" >&2; exit 1; }
cu() { curl -sS --max-time 20 --cacert "$FED_DIR/ca.pem" --connect-to "a.localhost:$PORT:127.0.0.1:$PORT" --connect-to "b.localhost:$PORT:127.0.0.1:$PORT" "$@"; }
json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }
wait_for() {
    local what=$1; shift
    local deadline=$((SECONDS + TIMEOUT))
    until "$@" >/dev/null 2>&1; do [ "$SECONDS" -lt "$deadline" ] || die "timed out waiting for $what"; sleep 2; done
    echo "ok: $what"
}
port_of() { [ "$1" = a ] && echo "$PA" || echo "$PB"; }
key_of() { sed -n "s/^POCKET_ID_API_KEY_$(echo "$1" | tr a-z A-Z)=//p" "$FED_DIR/env"; }
pid_api() { curl -fsS --max-time 10 -H "X-API-KEY: $(key_of "$1")" "http://localhost:$(port_of "$1")/api/$2"; }
pid_post() { curl -fsS --max-time 10 -X "$2" -H "Content-Type: application/json" -H "X-API-KEY: $(key_of "$1")" -d "$4" "http://localhost:$(port_of "$1")/api/$3"; }
sql() { fed compose exec -T "postgres-$1" psql -U harmony -d harmony -tA -c "$2"; }

# The app (with its own client library) is built into the server image by fed.sh up.
fed up >/dev/null
wait_for "A answers /readyz" cu -f https://a.localhost:$PORT/readyz
wait_for "B answers /readyz" cu -f https://b.localhost:$PORT/readyz
for s in a b; do
    wait_for "Pocket ID $s is up" curl -fsS "http://localhost:$(port_of $s)/.well-known/openid-configuration"
    wait_for "server $s set Pocket ID up" pid_api "$s" oidc/clients/harmony/scim-service-provider
done

# Users, synced to their server as actors. FED_USERS: {"name": {"id": ..., "stack": "a"}, ...}
users=
user() { # stack name
    local s=$1 name=$2 id provider
    id=$(pid_post "$s" POST users "{\"username\":\"$name\",\"email\":\"$name@example.org\",\"emailVerified\":true,\"firstName\":\"$name\",\"lastName\":\"Test\",\"displayName\":\"$name Test\",\"isAdmin\":false}" | json "d['id']")
    provider=$(pid_api "$s" oidc/clients/harmony/scim-service-provider | json "d['id']")
    curl -fsS --max-time 60 -X POST -H "X-API-KEY: $(key_of "$s")" "http://localhost:$(port_of "$s")/api/scim/service-provider/$provider/sync" >/dev/null
    local deadline=$((SECONDS + 60))
    until [ "$(sql "$s" "SELECT count(*) FROM actors WHERE external_id = '$id' AND active" | tr -d '[:space:]')" = 1 ]; do
        [ "$SECONDS" -lt "$deadline" ] || die "no actor for $name on $s"; sleep 2
    done
    users="$users${users:+,}\"$name\":{\"id\":\"$id\",\"stack\":\"$s\"}"
}
for n in alma arne aino asta axel ake ada agnes astrid anja arild arvid aud tora tyra; do user a $n; done
for n in bert bo bjorn bea bruno berit boel birk bodil britt brage tove liv; do user b $n; done
echo "ok: the users exist"

node_run() { $PODMAN run --rm -v "$web":/app:Z -v harmony-web-npm:/root/.npm -w /app "$@"; }
node_run "$NODE_IMAGE" sh -ec 'npm ci --no-audit --no-fund --silent'

# A test stops and starts server b of this stack by writing the word into /ctl/ask; the answer is
# the same word in /ctl/done.
mkdir "$work/ctl"
chmod 777 "$work/ctl"
(
    while sleep 1; do
        [ -f "$work/ctl/ask" ] || continue
        word=$(cat "$work/ctl/ask")
        rm -f "$work/ctl/ask"
        case $word in
        stop | start) fed compose "$word" harmony-b >/dev/null 2>&1 && echo "$word" >"$work/ctl/done" ;;
        esac
    done
) &
watcher=$!

$PODMAN run --rm --network host --ipc host --security-opt label=disable -v "$web":/app -v "$work/ctl":/ctl -w /app \
    -e FED_PORT="$PORT" -e FED_USERS="{$users}" \
    -e FED_POCKET_A="http://localhost:$PA" -e FED_POCKET_B="http://localhost:$PB" \
    -e FED_KEY_A="$(key_of a)" -e FED_KEY_B="$(key_of b)" -e FED_TURN_PORT="$TP" -e CI=1 \
    "$PW_IMAGE" npx playwright test -c playwright.fed.config.ts "$@"
echo "e2e-fed test passed"
