#!/bin/sh
# SPDX-FileCopyrightText: 2026 Harmony contributors
# SPDX-License-Identifier: Apache-2.0 OR MIT
#
# Builds the WebAssembly package (crate harmony-wasm: the chat Markdown renderer) from a checkout of
# the harmony repository and writes it to src/lib/wasm/, and the lazy-loaded
# code highlighter (crate harmony-highlight-wasm) to src/lib/wasm-highlight/. Needs the wasm32-unknown-unknown target and
# wasm-bindgen-cli (`cargo install wasm-bindgen-cli`, same version as the wasm-bindgen crate).
#   scripts/build-wasm.sh [path-to-harmony]      (default ../harmony)
set -eu
cd "$(dirname "$0")/.."
core=${1:-${HARMONY_CORE_DIR:-../harmony}}
(cd "$core" && cargo build -p harmony-wasm --release --target wasm32-unknown-unknown)
wasm-bindgen --target web --out-dir src/lib/wasm \
    "$core/target/wasm32-unknown-unknown/release/harmony_wasm.wasm"
(cd "$core" && cargo build -p harmony-highlight-wasm --release --target wasm32-unknown-unknown)
wasm-bindgen --target web --out-dir src/lib/wasm-highlight \
    "$core/target/wasm32-unknown-unknown/release/harmony_highlight_wasm.wasm"
