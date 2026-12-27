// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import { Pwa } from './pwa.svelte';

describe('Pwa', () => {
	it('offers the install prompt once the browser fires beforeinstallprompt, and clears it after use', async () => {
		const pwa = new Pwa();
		expect(pwa.canInstall).toBe(false);
		const prompt = vi.fn(async () => {});
		pwa.captureInstall({ preventDefault() {}, prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) });
		expect(pwa.canInstall).toBe(true);
		await pwa.install();
		expect(prompt).toHaveBeenCalled();
		expect(pwa.canInstall).toBe(false);
	});
	it('shows an update when a worker is waiting, and asks it to take over', () => {
		const pwa = new Pwa();
		const postMessage = vi.fn();
		expect(pwa.updateReady).toBe(false);
		pwa.waiting({ postMessage });
		expect(pwa.updateReady).toBe(true);
		pwa.applyUpdate(() => {});
		expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
	});
	it('offers a version that was already on its way when the page started', async () => {
		let changed = () => {};
		const installing = { state: 'installing', postMessage: vi.fn(), addEventListener: (_: string, f: () => void) => (changed = f) };
		const reg = { waiting: null, installing, addEventListener: () => {}, update: async () => {} };
		vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
		vi.stubGlobal('navigator', { onLine: true, serviceWorker: { controller: {}, getRegistration: async () => reg } });
		const pwa = new Pwa();
		const stop = pwa.start();
		await new Promise((r) => setTimeout(r, 0));
		installing.state = 'installed';
		changed();
		expect(pwa.updateReady).toBe(true);
		stop();
		vi.unstubAllGlobals();
	});
	it('tracks the browser being offline', () => {
		const pwa = new Pwa();
		pwa.setOnline(false);
		expect(pwa.online).toBe(false);
		pwa.setOnline(true);
		expect(pwa.online).toBe(true);
	});
});
