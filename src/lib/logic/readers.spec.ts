// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { Readers } from './readers.svelte';

/** A loader whose answers are given by hand, in any order. */
function loader() {
	const asked: { channel: string; answer: (r: string[] | null) => void; fail: () => void }[] = [];
	const load = (channel: string) =>
		new Promise<string[] | null>((answer, reject) => asked.push({ channel, answer, fail: () => reject(new Error('gone')) }));
	return { asked, load };
}
const tick = () => new Promise((r) => setTimeout(r));

describe('who can read a channel', () => {
	it('is asked when opened, and again when it may have changed while open', async () => {
		const { asked, load } = loader();
		const r = new Readers(load);
		r.refresh();
		expect(asked).toHaveLength(0);
		r.show('c1');
		expect([r.open, r.people]).toEqual([true, undefined]);
		asked[0].answer(['a', 'b']);
		await tick();
		expect(r.people).toEqual(['a', 'b']);
		r.refresh();
		// The list stays while the new one is on its way.
		expect(r.people).toEqual(['a', 'b']);
		asked[1].answer(['a']);
		await tick();
		expect(r.people).toEqual(['a']);
		r.close();
		r.refresh();
		expect(asked).toHaveLength(2);
		expect(r.open).toBe(false);
	});

	it('takes only the latest answer', async () => {
		const { asked, load } = loader();
		const r = new Readers(load);
		r.show('c1');
		r.refresh();
		asked[1].answer(['a']);
		asked[0].answer(['a', 'gone']);
		await tick();
		expect(r.people).toEqual(['a']);
		r.close();
		r.show('c2');
		expect([asked[2].channel, r.people]).toEqual(['c2', undefined]);
	});

	it('is not known when the library says so or the question fails', async () => {
		const { asked, load } = loader();
		const r = new Readers(load);
		r.show('c1');
		asked[0].answer(null);
		await tick();
		expect(r.people).toBeNull();
		r.refresh();
		asked[1].fail();
		await tick();
		expect(r.people).toBeNull();
	});
});
