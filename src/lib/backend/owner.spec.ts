// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TabOwner } from './owner';
import { fakeBrowser, type FakeTab } from './owner.fake';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A tab with what its owner was told. `closing`: what handing over waits for. */
function tab(b: ReturnType<typeof fakeBrowser>, storage = memory()) {
	const port: FakeTab = b.tab();
	const log: string[] = [];
	const owner = new TabOwner(port, storage, {
		handOver: () => {
			log.push('handOver');
			owner.release();
		},
		lost: () => log.push('lost'),
		elsewhere: (v) => log.push(v ? 'elsewhere' : 'here')
	});
	return { owner, port, log, storage };
}

function memory() {
	const data = new Map<string, string>();
	return {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v),
		removeItem: (k: string) => void data.delete(k)
	};
}

/** Starts `acquire` and says whether it got through by now. */
function watch(p: Promise<void>) {
	const state = { done: false };
	void p.then(() => (state.done = true));
	return state;
}

const run = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('one tab runs the client', () => {
	it('the first tab runs at once, a second one says it is elsewhere after a second', async () => {
		const b = fakeBrowser();
		const [a, c] = [tab(b), tab(b)];
		const first = watch(a.owner.acquire());
		await run(0);
		expect(first.done).toBe(true);
		const second = watch(c.owner.acquire());
		await run(999);
		expect(c.log).toEqual([]);
		await run(1);
		expect(c.log).toEqual(['elsewhere']);
		expect(second.done).toBe(false);
	});

	it('"Use it here" moves it: the owner hands over', async () => {
		const b = fakeBrowser();
		const [a, c] = [tab(b), tab(b)];
		void a.owner.acquire();
		const second = watch(c.owner.acquire());
		await run(1000);
		void c.owner.take();
		await run(0);
		expect(a.log).toContain('handOver');
		expect(second.done).toBe(true);
		expect(c.log).toEqual(['elsewhere', 'here']);
		await run(10_000);
		expect(a.log).not.toContain('lost');
	});

	it('a frozen owner is taken over after five seconds, and learns it', async () => {
		const b = fakeBrowser();
		const [a, c] = [tab(b), tab(b)];
		void a.owner.acquire();
		await run(0);
		a.port.freeze();
		const second = watch(c.owner.acquire());
		await run(1000);
		void c.owner.take();
		await run(4999);
		expect(second.done).toBe(false);
		await run(1);
		expect(second.done).toBe(true);
		expect(a.log).toContain('lost');
		expect(a.owner.owns).toBe(false);
	});

	it('two tabs that press "Use it here" at once leave one owner', async () => {
		for (const frozen of [false, true]) {
			const b = fakeBrowser();
			const [a, c, d] = [tab(b), tab(b), tab(b)];
			void a.owner.acquire();
			await run(0);
			if (frozen) a.port.freeze();
			void c.owner.acquire();
			void d.owner.acquire();
			await run(1000);
			void c.owner.take();
			void d.owner.take();
			await run(20_000);
			expect([c.owner.owns, d.owner.owns].filter(Boolean), `frozen: ${frozen}`).toHaveLength(1);
		}
	});

	it('the waiting tab starts by itself when the owner is gone, after a grace', async () => {
		const b = fakeBrowser();
		const [a, c] = [tab(b), tab(b)];
		void a.owner.acquire();
		const second = watch(c.owner.acquire());
		await run(1000);
		a.port.gone();
		await run(2999);
		expect(second.done).toBe(false);
		await run(1);
		expect(second.done).toBe(true);
		expect(c.log).toEqual(['elsewhere', 'here']);
	});

	it('a reload of the owner keeps it, although another tab waits', async () => {
		const b = fakeBrowser();
		const [a, c] = [tab(b), tab(b)];
		void a.owner.acquire();
		const waiting = watch(c.owner.acquire());
		await run(1000);
		a.port.reload();
		await run(500);
		const again = tab(b, a.storage);
		const first = watch(again.owner.acquire());
		await run(400);
		expect(first.done).toBe(true);
		expect(again.log).toEqual([]);
		await run(10_000);
		expect(waiting.done).toBe(false);
		expect(c.log).not.toContain('lost');
		// And it still hands over, or passes on, afterwards.
		again.port.gone();
		await run(3000);
		expect(waiting.done).toBe(true);
	});

	it('a reload of the only tab does not show the page', async () => {
		const b = fakeBrowser();
		const a = tab(b);
		void a.owner.acquire();
		await run(0);
		a.port.reload();
		const again = tab(b, a.storage);
		await run(0);
		void again.owner.acquire();
		await run(10_000);
		expect(again.log).toEqual([]);
		expect(again.owner.owns).toBe(true);
	});

	it('a duplicated tab, or one that comes back much later, does not take the lock', async () => {
		const b = fakeBrowser();
		const a = tab(b);
		void a.owner.acquire();
		await run(0);
		// Duplicated: the live page has written nothing to copy.
		const copy = memory();
		const dup = tab(b, copy);
		void dup.owner.acquire();
		await run(10_000);
		expect(a.log).toEqual([]);
		expect(dup.owner.owns).toBe(false);
		a.port.reload();
		await run(5000);
		await run(60_000);
		const back = tab(b, a.storage);
		void back.owner.acquire();
		await run(10_000);
		expect(back.owner.owns).toBe(false);
		expect(dup.owner.owns).toBe(true);
	});

	it('a release lets the next one in; without Web Locks every tab runs', async () => {
		const b = fakeBrowser();
		const [a, c] = [tab(b), tab(b)];
		void a.owner.acquire();
		const second = watch(c.owner.acquire());
		await run(0);
		a.owner.release();
		await run(0);
		expect(second.done).toBe(true);
		expect(c.log).toEqual([]);
		const alone = new TabOwner(undefined, memory(), { handOver() {}, lost() {}, elsewhere() {} });
		expect(alone.owns).toBe(true);
		await alone.acquire();
		await alone.take();
	});
});
