// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Content rules on sending and on reading (desktop `real/moderation.rs`: `check_outgoing`, `flag_incoming`).
import { describe, expect, it, vi } from 'vitest';
import { ContentGuard, blockedMessage } from './wasm-rules';

const rules = { version: 1, rules: [{ id: 'a', name: 'No ads' }] };
const mod = {
	blockingRule: vi.fn((_r: string, text: string) => (text.includes('buy') ? 'No ads' : undefined)),
	flaggingRule: vi.fn((_r: string, text: string) => (text.includes('hmm') ? 'Watch' : undefined))
};

describe('content rules', () => {
	it('block a message with the rule named, as the desktop words it', async () => {
		const guard = new ContentGuard(mod, async () => rules);
		expect(await guard.blocking('c', 'buy now', [])).toBe('No ads');
		expect(blockedMessage('No ads')).toBe('Blocked by the community rule "No ads". Change the message and send it again.');
		expect(await guard.blocking('c', 'hello', [])).toBeNull();
		expect(await guard.flagging('c', 'hmm')).toBe('Watch');
	});

	it('are fetched once per channel until forgotten or old', async () => {
		let t = 0;
		const fetch = vi.fn(async () => rules);
		const guard = new ContentGuard(mod, fetch, 1000, () => t);
		await guard.blocking('c', 'x', []);
		await guard.flagging('c', 'x');
		expect(fetch).toHaveBeenCalledTimes(1);
		guard.forget();
		await guard.blocking('c', 'x', []);
		expect(fetch).toHaveBeenCalledTimes(2);
		t = 5000;
		await guard.blocking('c', 'x', []);
		expect(fetch).toHaveBeenCalledTimes(3);
	});

	it('let the message through when the rules cannot be read or there are none', async () => {
		expect(await new ContentGuard(mod, async () => null).blocking('c', 'buy', [])).toBeNull();
		expect(await new ContentGuard(mod, async () => Promise.reject(new Error('down'))).blocking('c', 'buy', [])).toBeNull();
	});
});
