<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->

# Web client architecture

`web/` is a SvelteKit application built with `adapter-static`. It uses
`harmony-wasm` for all protocol logic, including per-session identity key
generation. The home server serves the built static files, so a deployment
needs no separate web host.

The protocol and server side are described in the harmony repository, `docs/architecture.md`.
