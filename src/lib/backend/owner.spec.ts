// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TabOwner, type TakeState, type Unsent } from './owner';
import { fakeBrowser, type FakeTab } from './owner.fake';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A tab with what its owner was told. `closing`: what handing over waits for. */
function tab(b: ReturnType<typeof fakeBrowser>, storage = memory(), opts: { stuck?: boolean; unsent?: Unsent } = {}) {
	const port: FakeTab = b.tab();
	const log: string[] = [];
	/** What this tab was told about its own "Use it here". */
	const takes: TakeState[] = [];
	const owner = new TabOwner(port, storage, {
		handOver: () => {
			log.push('handOver');
			if (!opts.stuck) owner.release();
		},
		lost: () => log.push('lost'),
		elsewhere: (v) => log.push(v ? 'elsewhere' : 'here'),
		taking: (state) => takes.push(state),
		unsent: () => opts.unsent
	});
	return { owner, port, log, storage, takes };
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
		a.port.thaw();
		await run(0);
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
		const alone = new TabOwner(undefined, memory(), { handOver() {}, lost() {}, elsewhere() {}, taking() {}, unsent: () => undefined });
		expect(alone.owns).toBe(true);
		await alone.acquire();
		await alone.take();
	});

	/** A runs; the others wait in the order given. */
	async function running(b: ReturnType<typeof fakeBrowser>, waiting: number, opts: Parameters<typeof tab>[2] = {}) {
		const a = tab(b, memory(), opts);
		void a.owner.acquire();
		await run(0);
		const rest = Array.from({ length: waiting }, () => tab(b));
		for (const t of rest) void t.owner.acquire();
		await run(1000);
		return [a, ...rest];
	}
	const owners = (tabs: ReturnType<typeof tab>[]) => tabs.map((t) => t.owner.owns);

	it('with three tabs, "Use it here" in the youngest starts that one', async () => {
		const [a, c, d] = await running(fakeBrowser(), 2);
		void d.owner.take();
		await run(60_000);
		expect(owners([a, c, d])).toEqual([false, false, true]);
		// The one passed over is still in the queue.
		d.port.gone();
		await run(3000);
		expect(c.owner.owns || a.owner.owns).toBe(true);
	});

	it('several waiting tabs hear the same take: the asker is first, the others stay queued', async () => {
		const [a, c, d, e] = await running(fakeBrowser(), 3);
		void e.owner.take();
		await run(60_000);
		expect(owners([a, c, d, e])).toEqual([false, false, false, true]);
		e.port.gone();
		await run(3000);
		c.port.gone();
		await run(3000);
		expect(d.owner.owns).toBe(true);
	});

	it('a tab that only takes (a sign-in) gets it, although others waited longer', async () => {
		const b = fakeBrowser();
		const [a, c] = await running(b, 1);
		const d = tab(b);
		const signedIn = watch(d.owner.take({ signIn: true }));
		await run(10_000);
		expect(signedIn.done).toBe(true);
		expect(owners([a, c, d])).toEqual([false, false, true]);
	});

	it('of two sign-ins at the same moment one is told and the other gets the client', async () => {
		const b = fakeBrowser();
		const [a] = await running(b, 0);
		const [c, d] = [tab(b), tab(b)];
		const ends = [c, d].map((t) => t.owner.take({ signIn: true }).then(() => 'here', (e: Error) => e.message));
		await run(60_000);
		expect((await Promise.all(ends)).sort()).toEqual(['You signed in in another tab.', 'here']);
		expect([c.owner.owns, d.owner.owns].filter(Boolean)).toHaveLength(1);
		expect(a.owner.owns).toBe(false);
	});

	it('the later of two presses wins, and the earlier one does not take it by force later', async () => {
		const [a, c, d] = await running(fakeBrowser(), 2);
		void c.owner.take();
		await run(1);
		void d.owner.take();
		await run(120_000);
		expect([c.log, d.log].flat()).not.toContain('lost');
		expect(owners([a, c, d]).filter(Boolean)).toHaveLength(1);
		expect(c.takes.at(-1)).toBe('idle');
		void a.owner.take();
		await run(1000);
		expect(a.owner.owns).toBe(true);
	});

	it('an owner that comes back to a tab that runs asks it, and does not steal', async () => {
		const b = fakeBrowser();
		const [a, c] = await running(b, 1);
		a.port.reload();
		await run(20_000);
		expect(c.owner.owns).toBe(true);
		const again = tab(b, a.storage);
		void again.owner.acquire();
		await run(2000);
		expect(c.log).toContain('handOver');
		expect(c.log).not.toContain('lost');
		expect(again.owner.owns).toBe(true);
	});

	it('an owner that comes back leaves a tab the user chose meanwhile', async () => {
		const b = fakeBrowser();
		const [a, c] = await running(b, 1);
		a.port.reload();
		await run(500);
		void c.owner.take();
		await run(1000);
		const again = tab(b, a.storage);
		void again.owner.acquire();
		await run(60_000);
		expect(c.log).not.toContain('lost');
		expect(c.log).not.toContain('handOver');
		expect(owners([c, again])).toEqual([true, false]);
		expect(again.log).toEqual(['elsewhere']);
	});

	it('an owner that answers and does nothing is taken over', async () => {
		const [a, c] = await running(fakeBrowser(), 1, { stuck: true });
		void c.owner.take();
		await run(20_000);
		expect(c.owner.owns).toBe(false);
		await run(15_000);
		expect(c.owner.owns).toBe(true);
		expect(a.log).toContain('lost');
	});

	const UNSENT = { messages: 2, drafts: 1, uploads: 0 };

	it('an owner with unsent things says so, and hands over only when told to', async () => {
		const [a, c] = await running(fakeBrowser(), 1, { unsent: UNSENT });
		void c.owner.take();
		await run(60_000);
		expect(c.takes).toEqual(['moving', UNSENT]);
		expect(a.log).toEqual([]);
		expect(owners([a, c])).toEqual([true, false]);
		void c.owner.take({ anyway: true });
		await run(0);
		expect(a.log).toContain('handOver');
		expect(c.owner.owns).toBe(true);
		expect(c.takes.at(-1)).toBe('idle');
	});

	it('a cancel leaves the owner running and the asker waiting', async () => {
		const [a, c] = await running(fakeBrowser(), 1, { unsent: UNSENT });
		void c.owner.take();
		await run(0);
		c.owner.cancel();
		await run(60_000);
		expect(c.takes.at(-1)).toBe('idle');
		expect(a.log).toEqual([]);
		expect(owners([a, c])).toEqual([true, false]);
		// Still in the queue: it starts when the owner closes.
		a.port.gone();
		await run(3000);
		expect(c.owner.owns).toBe(true);
	});

	it('an owner that freezes after the warning is taken over once the user goes on', async () => {
		const [a, c] = await running(fakeBrowser(), 1, { unsent: UNSENT });
		void c.owner.take();
		await run(0);
		a.port.freeze();
		void c.owner.take({ anyway: true });
		await run(5000);
		expect(c.owner.owns).toBe(true);
		a.port.thaw();
		await run(0);
		expect(a.owner.owns).toBe(false);
	});

	it('an owner that wakes up too late does not put its warning over the tab that runs', async () => {
		const [a, c] = await running(fakeBrowser(), 1, { unsent: UNSENT });
		a.port.freeze();
		void c.owner.take();
		await run(5000);
		expect(c.owner.owns).toBe(true);
		a.port.thaw();
		await run(60_000);
		expect(owners([a, c])).toEqual([false, true]);
		expect(c.log.at(-1)).toBe('here');
		expect(c.takes.at(-1)).toBe('idle');
	});

	it('a press after a sign-in in another tab does not take that tab by force', async () => {
		const [a, c, d] = await running(fakeBrowser(), 2);
		a.port.freeze();
		void d.owner.take({ signIn: true });
		await run(1000);
		void c.owner.take();
		await run(60_000);
		expect(owners([c, d])).toEqual([false, true]);
		expect(d.log).not.toContain('lost');
		expect(c.takes.at(-1)).toBe('idle');
	});

	it('an owner that comes back leaves a tab that signed in meanwhile', async () => {
		const b = fakeBrowser();
		const [a, c] = await running(b, 1);
		a.port.reload();
		void c.owner.take({ signIn: true });
		await run(1000);
		const again = tab(b, a.storage);
		void again.owner.acquire();
		await run(60_000);
		expect(owners([c, again])).toEqual([true, false]);
		expect(c.log).not.toContain('handOver');
	});

	it('an owner reloaded while it closes does not take the client back', async () => {
		const b = fakeBrowser();
		const [a, c] = await running(b, 1, { stuck: true });
		void c.owner.take();
		await run(1000);
		expect(a.log).toContain('handOver');
		a.port.reload();
		const again = tab(b, a.storage);
		void again.owner.acquire();
		await run(60_000);
		expect(owners([c, again])).toEqual([true, false]);
		expect(c.log).not.toContain('handOver');
	});
});
