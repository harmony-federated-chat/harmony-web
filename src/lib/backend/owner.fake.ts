// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Web Locks and a BroadcastChannel for tests: tabs of one browser that can freeze or close.

import type { TabEnv, TabMessage } from './owner';

export interface FakeTab extends TabEnv {
	/** Hears no messages any more (its locks can still be taken). */
	freeze(): void;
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
							const request: Request = { tab, callback, resolve, reject };
							if (options.steal) {
								holder?.reject(aborted());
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
					}
				},
				freeze() {
					frozen = true;
					tabs.delete(tab);
				},
				gone() {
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
