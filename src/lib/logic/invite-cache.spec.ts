// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it, vi } from 'vitest';
import type { InvitePreview } from '../backend/types';
import { InviteCache } from './invite-cache.svelte';

const preview: InvitePreview = { code: 'a', communityName: 'Garden', memberCount: 2, inviterName: 'Zed' };
const here = { code: 'a', host: null };

describe('invite previews', () => {
	it('asks once for the same server and code', async () => {
		const get = vi.fn(async () => preview);
		const cache = new InviteCache(get);
		await Promise.all([cache.load(here), cache.load(here)]);
		await cache.load(here);
		expect(get).toHaveBeenCalledTimes(1);
		expect(cache.get(here)).toEqual({ state: 'ok', preview });
		await cache.load({ code: 'a', host: 'other.example' });
		expect(get).toHaveBeenLastCalledWith('a', 'other.example');
	});

	it('keeps that an invite is gone', async () => {
		const get = vi.fn(async () => null);
		const cache = new InviteCache(get);
		await cache.load(here);
		cache.newView();
		await cache.load(here);
		expect(cache.get(here)).toEqual({ state: 'gone' });
		expect(get).toHaveBeenCalledTimes(1);
	});

	it('keeps a failure until a new view or a press', async () => {
		const get = vi.fn(async (): Promise<InvitePreview> => Promise.reject(new Error('down')));
		const cache = new InviteCache(get);
		await cache.load(here);
		await cache.load(here);
		expect(cache.get(here)).toEqual({ state: 'failed' });
		expect(get).toHaveBeenCalledTimes(1);
		cache.newView();
		expect(cache.get(here)).toBeUndefined();
		await cache.load(here);
		await cache.load(here, true);
		expect(get).toHaveBeenCalledTimes(3);
	});

	it('drops an answer that comes after it was cleared', async () => {
		let answer!: (p: InvitePreview) => void;
		const cache = new InviteCache(() => new Promise<InvitePreview>((r) => (answer = r)));
		const loading = cache.load(here);
		cache.clear();
		answer(preview);
		await loading;
		expect(cache.get(here)).toBeUndefined();
	});
});
