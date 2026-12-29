// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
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
		vi.stubGlobal('document', { addEventListener: () => {}, removeEventListener: () => {} });
		vi.stubGlobal('navigator', { onLine: true, serviceWorker: { controller: {}, getRegistration: async () => reg } });
		const pwa = new Pwa();
		const stop = pwa.start();
		await new Promise((r) => setTimeout(r, 0));
		installing.state = 'installed';
		changed();
		await vi.waitFor(() => expect(pwa.updateReady).toBe(true));
		stop();
		vi.unstubAllGlobals();
	});
	describe('Reload', () => {
		/** A page with `waiting` ready, as `start` finds it, and a way to let a version take control. */
		async function page(waiting: { state: string; postMessage: (m: unknown) => void }) {
			vi.useFakeTimers();
			const shown: (() => void)[] = [];
			vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: (_: string, f: () => void) => shown.push(f), removeEventListener: () => {} });
			const restarted = vi.fn();
			const control: (() => void)[] = [];
			const reg = { waiting: waiting as typeof waiting | null, installing: null, addEventListener: () => {}, update: vi.fn(async () => {}) };
			vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
			const serviceWorker = { controller: {}, getRegistration: async () => reg, addEventListener: (_: string, f: () => void) => control.push(f) };
			vi.stubGlobal('navigator', { onLine: true, serviceWorker });
			const pwa = new Pwa();
			const stop = pwa.start(restarted);
			await vi.advanceTimersByTimeAsync(0);
			expect(pwa.updateReady).toBe(true);
			return { pwa, reg, reload: vi.fn(), restarted, show: () => shown.forEach((f) => f()), controlled: () => control.forEach((f) => f()), stop };
		}
		afterEach(() => {
			vi.useRealTimers();
			vi.unstubAllGlobals();
		});

		it('reloads once, when the new version has taken over', async () => {
			const worker = { state: 'installed', postMessage: vi.fn() };
			const { pwa, reload, controlled, stop } = await page(worker);
			pwa.applyUpdate(reload);
			pwa.applyUpdate(reload);
			expect(worker.postMessage.mock.calls.filter(([m]) => m.type === 'SKIP_WAITING')).toHaveLength(1);
			expect(pwa.updating).toBe(true);
			expect(reload).not.toHaveBeenCalled();
			controlled();
			await vi.advanceTimersByTimeAsync(60_000);
			expect(reload).toHaveBeenCalledTimes(1);
			stop();
		});
		it('reloads at once when another tab let the new version take over already', async () => {
			const worker = { state: 'installed', postMessage: vi.fn() };
			const { pwa, reg, reload, stop } = await page(worker);
			worker.state = 'activated';
			reg.waiting = null;
			pwa.applyUpdate(reload);
			expect(reload).toHaveBeenCalledTimes(1);
			stop();
		});
		it('asks the version that waits now, when a newer one replaced the one it was told of', async () => {
			const worker = { state: 'installed', postMessage: vi.fn() };
			const { pwa, reg, reload, stop } = await page(worker);
			const newer = { state: 'installed', postMessage: vi.fn() };
			worker.state = 'redundant';
			reg.waiting = newer;
			pwa.applyUpdate(reload);
			expect(newer.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
			expect(worker.postMessage).not.toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
			stop();
		});
		it('lets a version that waits at the start take over by itself, but not later on', async () => {
			const worker = { state: 'installed', postMessage: vi.fn() };
			let p = await page(worker);
			expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING_IF_ALONE' });
			p.controlled();
			expect(p.restarted).toHaveBeenCalledTimes(1);
			p.stop();
			p = await page(worker);
			await vi.advanceTimersByTimeAsync(5000);
			p.controlled();
			expect(p.restarted).not.toHaveBeenCalled();
			expect(p.pwa.updateReady).toBe(true);
			p.stop();
		});
		it('looks for a new version when the app comes back to the screen, at most each minute', async () => {
			const { reg, show, stop } = await page({ state: 'installed', postMessage: vi.fn() });
			show();
			expect(reg.update).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(61_000);
			show();
			show();
			expect(reg.update).toHaveBeenCalledTimes(1);
			stop();
		});
		it('reloads anyway when the new version does not take over soon', async () => {
			const { pwa, reload, stop } = await page({ state: 'installed', postMessage: vi.fn() });
			pwa.applyUpdate(reload);
			await vi.advanceTimersByTimeAsync(3000);
			expect(reload).toHaveBeenCalledTimes(1);
			stop();
		});
	});
	it('tracks the browser being offline', () => {
		const pwa = new Pwa();
		pwa.setOnline(false);
		expect(pwa.online).toBe(false);
		pwa.setOnline(true);
		expect(pwa.online).toBe(true);
	});
});
