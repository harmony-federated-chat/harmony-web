#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Harmony contributors
# SPDX-License-Identifier: Apache-2.0 OR MIT
#
# The installable app (e2e-pwa/) on a production build with the mock backend:
#
#   scripts/e2e-pwa.sh                (npm run test:e2e-pwa)
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${PODMAN:-}" ]; then
    if command -v podman >/dev/null 2>&1; then PODMAN=podman; else PODMAN="distrobox-host-exec podman"; fi
fi
PW_VERSION=$(sed -n 's/.*"@playwright\/test": "\([0-9.]*\)".*/\1/p' package.json)
PW_IMAGE=${PW_IMAGE:-mcr.microsoft.com/playwright:v$PW_VERSION-noble}
$PODMAN run --rm --ipc host --security-opt label=disable -v "$PWD":/app -w /app \
    -e CI=1 -e PWA_PORT="${PWA_PORT:-4174}" \
    "$PW_IMAGE" sh -ec 'npm ci --no-audit --no-fund --silent; npx playwright test -c playwright.pwa.config.ts "$@"' sh "$@"
