// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Web Locks and a BroadcastChannel for tests: tabs of one browser that can freeze or close.

import type { TabEnv, TabMessage } from './owner';

export interface FakeTab extends TabEnv {
	/** Runs nothing any more (its locks can still be taken). */
	freeze(): void;
	/** Wakes up: hears what it missed, the messages before the loss of its lock, like Chromium. */
	thaw(): void;
	/** Its page is left, then it is gone. */
	reload(): void;
	/** Closed or reloaded: its locks go free and its requests are gone. */
	gone(): void;
}

interface Request {
	tab: FakeTab;
	callback: () => Promise<unknown>;
	resolve: (value: unknown) => void;
	reject: (reason: Error) => void;
}

const aborted = () => Object.assign(new Error('The lock request was aborted.'), { name: 'AbortError' });

export function fakeBrowser() {
	let holder: Request | undefined;
	let queue: Request[] = [];
	const tabs = new Set<FakeTab>();
	/** What the frozen tabs missed. */
	const missed = new Map<FakeTab, { messages: TabMessage[]; losses: (() => void)[] }>();

	const grant = () => {
		if (holder || !queue.length) return;
		const request = (holder = queue.shift()!);
		queueMicrotask(() => {
			void request.callback().then((value) => {
				request.resolve(value);
				if (holder === request) holder = undefined;
				grant();
			});
		});
	};

	return {
		tab(): FakeTab {
			let frozen = false;
			let leave = () => {};
			const tab: FakeTab = {
				onLeave: (listener) => void (leave = listener),
				reload() {
					leave();
					this.gone();
				},
				locks: {
					request: ((_name: string, options: LockOptions, callback: () => Promise<unknown>) =>
						new Promise<unknown>((resolve, reject) => {
							// Code runs in a frozen tab again: the lock manager's news come in order, so
							// what it lost is told before this request is answered.
							for (const lose of missed.get(tab)?.losses.splice(0) ?? []) lose();
							if (options.ifAvailable) {
								const free = !holder && !queue.length;
								queueMicrotask(() => void (callback as (l: unknown) => Promise<unknown>)(free ? {} : null).then(resolve));
								return;
							}
							const request: Request = { tab, callback, resolve, reject };
							if (options.steal) {
								const loser = holder;
								const lose = () => loser?.reject(aborted());
								const asleep = loser && missed.get(loser.tab);
								if (asleep) asleep.losses.push(lose);
								else lose();
								holder = undefined;
								queue.unshift(request);
							} else {
								queue.push(request);
								options.signal?.addEventListener('abort', () => {
									if (!queue.includes(request)) return;
									queue = queue.filter((q) => q !== request);
									reject(aborted());
								});
							}
							grant();
						})) as LockManager['request']
				},
				channel: {
					onmessage: null,
					postMessage: (message: TabMessage) => {
						for (const other of tabs) {
							if (other !== tab) queueMicrotask(() => other.channel.onmessage?.({ data: message }));
						}
						for (const [other, m] of missed) if (other !== tab) m.messages.push(message);
					}
				},
				freeze() {
					frozen = true;
					tabs.delete(tab);
					missed.set(tab, { messages: [], losses: [] });
				},
				thaw() {
					const m = missed.get(tab);
					if (!m) return;
					frozen = false;
					missed.delete(tab);
					tabs.add(tab);
					for (const message of m.messages) tab.channel.onmessage?.({ data: message });
					for (const lose of m.losses) lose();
				},
				gone() {
					missed.delete(tab);
					if (!frozen) tabs.delete(tab);
					queue = queue.filter((q) => q.tab !== tab);
					if (holder?.tab === tab) holder = undefined;
					grant();
				}
			};
			tabs.add(tab);
			return tab;
		}
	};
}
