<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->

# harmony-web

The Harmony web client (SvelteKit, `adapter-static`). Harmony is end-to-end encrypted, federated community
chat. Part of the [harmony-federated-chat](https://github.com/harmony-federated-chat) organisation.

The built app (`build/`) is served by the Harmony server: the server image of the
[harmony](https://github.com/harmony-federated-chat/harmony) repository takes this repository as a build context
(`make image` there, with this checkout next to it).

## Build and test

Needs Node 26 and npm.

```sh
npm ci
npm run check    # svelte-check
npm test         # vitest
npm run build    # static site in build/
npm run dev      # dev server
```

## WebAssembly package

Shared client code (the chat Markdown renderer) is the `harmony-wasm` crate of the harmony repository,
compiled to WebAssembly. It is not committed here; build it from a sibling checkout:

```sh
git clone git@github.com:harmony-federated-chat/harmony.git ../harmony
scripts/build-wasm.sh            # writes src/lib/wasm/ (gitignored)
```

The web app does not import the package yet, so `npm ci`, `check`, `test` and `build` work without it. In CI,
the `wasm` job checks out harmony (private: needs the `HARMONY_CORE_DEPLOY_KEY` secret) and builds it.

## Feature parity with the desktop client

The desktop client (`harmony-desktop`) and the web client (`harmony-web`) have the same features. Until the web client catches up (task F2), the desktop client is the reference it ports from. After that, a feature added, changed or removed in one client goes into the other in the same change. The only exceptions are features the other platform can't support, and those are listed with the reason in the parity checklist.

## Other repositories

[harmony](https://github.com/harmony-federated-chat/harmony),
[harmony-spec](https://github.com/harmony-federated-chat/harmony-spec),
[harmony-desktop](https://github.com/harmony-federated-chat/harmony-desktop),
[harmony-deploy](https://github.com/harmony-federated-chat/harmony-deploy),
[harmony-design](https://github.com/harmony-federated-chat/harmony-design).

Licence: Apache-2.0 OR MIT.
