// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Backend } from './backend';
import { MockBackend } from './mock';
import type { HarmonyWasm } from './wasm-api';

export type { Backend } from './backend';
export * from './types';

/** The generated package (scripts/build-wasm.sh); empty when it was not built. */
const packages = import.meta.glob<HarmonyWasm & { default: () => Promise<unknown> }>('../wasm/harmony_wasm.js');

/**
 * The one place that picks the backend: the Harmony client library (`harmony-wasm`) when the
 * package was built, the in-memory mock otherwise, with `VITE_BACKEND=mock`, or with `?mock` in
 * the address (the dev preview).
 */
export async function createBackend(): Promise<Backend> {
	const load = packages['../wasm/harmony_wasm.js'];
	const mock = import.meta.env.VITE_BACKEND === 'mock' || new URLSearchParams(location.search).has('mock');
	if (mock || (!load && import.meta.env.DEV)) return new MockBackend();
	// A release without the client library must not show made-up data.
	if (!load) throw new Error('This build of the app has no Harmony client library (harmony-wasm).');
	const [mod, { WasmBackend }, { browserEnv }] = await Promise.all([load(), import('./wasm'), import('./browser')]);
	await mod.default();
	return new WasmBackend(mod, browserEnv());
}
