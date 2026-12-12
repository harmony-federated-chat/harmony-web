#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Harmony contributors
# SPDX-License-Identifier: Apache-2.0 OR MIT
#
# The phone layout in Chromium (e2e-mobile/, Playwright's container image), on the mock backend:
# no server stack. Screenshots go to SHOTS_DIR (default: test-results-mobile/shots).
#
#   scripts/e2e-mobile.sh                (npm run test:e2e-mobile)
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${PODMAN:-}" ]; then
    if command -v podman >/dev/null 2>&1; then PODMAN=podman; else PODMAN="distrobox-host-exec podman"; fi
fi
PW_VERSION=$(sed -n 's/.*"@playwright\/test": "\([0-9.]*\)".*/\1/p' package.json)
PW_IMAGE=${PW_IMAGE:-mcr.microsoft.com/playwright:v$PW_VERSION-noble}
shots=${SHOTS_DIR:-}
mounts=()
[ -n "$shots" ] && { mkdir -p "$shots"; mounts=(-v "$shots":/shots:Z -e SHOTS_DIR=/shots); }
$PODMAN run --rm --ipc host --security-opt label=disable -v "$PWD":/app -w /app "${mounts[@]}" \
    -e CI=1 -e MOBILE_PORT="${MOBILE_PORT:-4173}" \
    "$PW_IMAGE" sh -ec 'npm ci --no-audit --no-fund --silent; npx playwright test -c playwright.mobile.config.ts "$@"' sh "$@"
