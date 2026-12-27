// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, expect, it, vi } from 'vitest';
import { closeShown, showOwn } from './push-browser';

afterEach(() => vi.unstubAllGlobals());

it('closes what the worker shows at every registration: one conversation, or all', async () => {
	const shown = ['a', 'b', 'a'].map((tag) => ({ tag, close: vi.fn() }));
	const reg = (list: typeof shown) => ({ getNotifications: async (f?: { tag: string }) => list.filter((n) => !f || n.tag === f.tag) });
	vi.stubGlobal('navigator', { serviceWorker: { getRegistrations: async () => [reg(shown.slice(0, 2)), reg(shown.slice(2))] } });
	await closeShown('a');
	expect(shown.map((n) => n.close.mock.calls.length)).toEqual([1, 0, 1]);
	await closeShown();
	expect(shown.map((n) => n.close.mock.calls.length)).toEqual([2, 1, 2]);
});

it('does nothing in a browser without service workers', async () => {
	vi.stubGlobal('navigator', {});
	await expect(closeShown()).resolves.toBeUndefined();
});

it("an open tab's own notification takes the place of the worker's", async () => {
	const old = { close: vi.fn() };
	vi.stubGlobal('navigator', { serviceWorker: { getRegistrations: async () => [{ getNotifications: async () => [old] }] } });
	const made = vi.fn();
	vi.stubGlobal('Notification', class { constructor(...a: unknown[]) { made(...a); } });
	showOwn('Anna', { body: 'hi', tag: 'c' }, '/channels/@me/c', () => {});
	expect(made).toHaveBeenCalledWith('Anna', { body: 'hi', tag: 'c' });
	await vi.waitFor(() => expect(old.close).toHaveBeenCalled());
});

it('where only the worker may show one (Android), the old one is replaced, never just closed', async () => {
	const old = { close: vi.fn() };
	const reg = { scope: 'https://h.test/app/', getNotifications: async () => [old], showNotification: vi.fn(async () => {}) };
	vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => reg, getRegistrations: async () => [reg] } });
	vi.stubGlobal('Notification', class { constructor() { throw new TypeError('Illegal constructor'); } });
	showOwn('Anna', { body: 'hi', tag: 'c' }, '/channels/@me/c', () => {});
	await vi.waitFor(() => expect(reg.showNotification).toHaveBeenCalledWith('Anna', { body: 'hi', tag: 'c', renotify: true, data: { url: '/app/channels/@me/c' } }));
	expect(old.close).not.toHaveBeenCalled();
});
