#!/bin/sh
# SPDX-FileCopyrightText: 2026 Harmony contributors
# SPDX-License-Identifier: Apache-2.0 OR MIT
#
# Builds the WebAssembly package (crate harmony-wasm: the chat Markdown renderer) from a checkout of
# the harmony repository and writes it to src/lib/wasm/, and the lazy-loaded
# code highlighter (crate harmony-highlight-wasm) to src/lib/wasm-highlight/, and the service worker's
# reader for push notifications (crate harmony-push-wasm) to src/lib/wasm-push/. Needs the wasm32-unknown-unknown target and
# wasm-bindgen-cli (`cargo install wasm-bindgen-cli`, same version as the wasm-bindgen crate).
#   scripts/build-wasm.sh [path-to-harmony]      (default ../harmony)
set -eu
cd "$(dirname "$0")/.."
core=${1:-${HARMONY_CORE_DIR:-../harmony}}
(cd "$core" && cargo build -p harmony-wasm --profile wasm --target wasm32-unknown-unknown)
wasm-bindgen --target web --remove-name-section --remove-producers-section --out-dir src/lib/wasm \
    "$core/target/wasm32-unknown-unknown/wasm/harmony_wasm.wasm"
(cd "$core" && cargo build -p harmony-highlight-wasm --profile wasm --target wasm32-unknown-unknown)
wasm-bindgen --target web --remove-name-section --remove-producers-section --out-dir src/lib/wasm-highlight \
    "$core/target/wasm32-unknown-unknown/wasm/harmony_highlight_wasm.wasm"
(cd "$core" && cargo build -p harmony-push-wasm --profile wasm --target wasm32-unknown-unknown)
wasm-bindgen --target web --remove-name-section --remove-producers-section --out-dir src/lib/wasm-push \
    "$core/target/wasm32-unknown-unknown/wasm/harmony_push_wasm.wasm"
