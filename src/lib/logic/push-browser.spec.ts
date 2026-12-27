// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, expect, it, vi } from 'vitest';
import { closeShown } from './push-browser';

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
