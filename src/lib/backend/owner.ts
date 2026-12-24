// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// One tab (or window) of the browser runs the client: two would write over each other's
// encryption state. A Web Lock says which one; a BroadcastChannel asks it to hand over.

import { OWNER_LOCK } from '../logic/push';

/** When this tab's page was left while it held the lock (`sessionStorage`). A duplicated tab has
 * no such note: it is written only on the way out, and read once. */
const WAS_OWNER = 'harmony.owner';
/** A page that comes this soon after the owner left in the same tab takes the lock back. */
const RECLAIM_WITHIN = 30_000;
/** A reload releases the lock with the old page: how long before the page says it is elsewhere. */
const SHOW_AFTER = 1000;
/** How long the other tab has to answer before the lock is taken from it (it may be frozen). */
const ANSWER_WITHIN = 5000;
/** A tab that waited and got the lock waits before it starts: the owner may only have reloaded. */
const GRACE = 3000;
/** How long a reloaded owner waits before it asks for its lock back. */
const RECLAIM_AFTER = 300;
/** How long an owner that answered has to give the lock up. Longer than any hand-over: the start
 * of a client, a sign-out and a close each have a limit of their own (`wasm.ts`). */
const HAND_OVER_WITHIN = 30_000;

/** What a hand-over would lose in the owner: counts only, never the texts. */
export interface Unsent {
	messages: number;
	drafts: number;
	uploads: number;
}

/** Where this tab's "Use it here" is: not asked, asked, or the owner has unsent things. */
export type TakeState = 'idle' | 'moving' | Unsent;

export type TabMessage =
	/** `at`: when it was asked for, so that the latest wins. `anyway`: the person knows what is
	 * lost. `reclaim`: a reloaded owner asks, which was left at that time. */
	| { type: 'take'; from: string; at: number; anyway?: boolean; reclaim?: number }
	/** The owner hands over, or first says what would be lost. */
	| { type: 'ack'; from: string; to: string; unsent?: Unsent }
	/** The person chose this tab after the asking one was left or asked. */
	| { type: 'keep'; from: string; to: string; signingIn?: boolean };

/** What the browser gives for it; a test stands in for it. */
export interface TabEnv {
	locks: Pick<LockManager, 'request'>;
	channel: {
		postMessage(message: TabMessage): void;
		onmessage: ((e: { data: TabMessage }) => void) | null;
	};
	/** Calls `listener` when the page is left: a reload, or another address. */
	onLeave(listener: () => void): void;
}

export interface OwnerHooks {
	/** Another tab wants the client: close it, then call `release`. */
	handOver(): void;
	/** Another tab has taken the lock: nothing more may be stored or sent. */
	lost(): void;
	/** Whether another tab has the client and this one waits. */
	elsewhere(value: boolean): void;
	/** Where this tab's "Use it here" is. */
	taking(state: TakeState): void;
	/** What a hand-over would lose here; undefined if nothing. */
	unsent(): Unsent | undefined;
	/** Whether a sign-in is registering its device here: another one gives way to it. */
	signingIn?(): boolean;
}

interface Held {
	release(): void;
}

export class TabOwner {
	private id = Math.random().toString(36).slice(2);
	private held?: Held;
	/** The request waiting in the lock's queue. */
	private queued?: AbortController;
	/** Resolves once the lock is held and this tab may start. */
	private wanted?: { promise: Promise<void>; resolve: () => void };
	/** The person, or a sign-in, asked for the lock: no grace then. */
	private asked = false;
	private outbid?: (busy: boolean) => void;
	/** The time of that ask, 0 without one: a later one goes first. */
	private askedAt = 0;
	/** When the person last asked for it, or signed in, in this tab: it stays against an older owner. */
	private pressedAt = 0;
	private ready = false;
	/** Closing the client for another tab. */
	private handing = false;
	private shown = false;
	/** When the page before this one, in this tab, was left as the owner. */
	private left = 0;
	private timers: Partial<Record<'show' | 'answer' | 'grace' | 'reclaim', ReturnType<typeof setTimeout>>> = {};

	constructor(
		private tabs: TabEnv | undefined,
		private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
		private hooks: OwnerHooks
	) {
		if (!tabs) return;
		const left = Number(storage.getItem(WAS_OWNER));
		storage.removeItem(WAS_OWNER);
		if (left && Date.now() - left < RECLAIM_WITHIN) this.left = left;
		tabs.channel.onmessage = (e) => this.heard(e.data);
		tabs.onLeave(() => {
			// Not while it closes for another tab: that one was chosen.
			if (this.ready) storage.setItem(WAS_OWNER, String(Date.now()));
		});
	}

	/** Whether this tab may run the client. Without Web Locks every tab may. */
	get owns(): boolean {
		return !this.tabs || this.ready;
	}

	/** Whether the lock was not taken from this tab. A frozen one may not have heard yet: the loss
	 * is told before a later request is answered. */
	async stillHeld(): Promise<boolean> {
		if (!this.tabs) return true;
		await this.tabs.locks.request(`${OWNER_LOCK}.probe`, { ifAvailable: true }, async () => {});
		return this.held !== undefined;
	}

	/** Waits for the lock; says after a moment that the client is elsewhere. */
	acquire(): Promise<void> {
		if (this.owns) return Promise.resolve();
		if (this.wanted) return this.wanted.promise;
		const promise = this.want();
		if (this.left) {
			// A tab that took it meanwhile is asked, so that it hands over in order.
			const left = this.left;
			this.left = 0;
			this.timers.reclaim = setTimeout(() => void this.take({ reclaim: left }), RECLAIM_AFTER);
		}
		this.timers.show = setTimeout(() => this.show(true), SHOW_AFTER);
		this.enqueue();
		return promise;
	}

	/** Takes the client over from whichever tab has it: "Use it here" (again with `anyway` after
	 * the warning), a sign-in, or an owner that was reloaded. */
	take(how: { anyway?: boolean; signIn?: boolean; reclaim?: number } = {}): Promise<void> {
		if (this.owns) return Promise.resolve();
		const promise = this.wanted?.promise ?? this.want();
		this.asked = true;
		this.askedAt = how.reclaim ?? (how.signIn ? Number.MAX_SAFE_INTEGER : Date.now());
		if (how.reclaim === undefined) this.pressedAt = this.askedAt;
		// Holding it already, in the grace.
		if (this.held) {
			this.start();
			return promise;
		}
		// Of two sign-ins at the same moment one gives way, and is told so.
		const result = how.signIn
			? new Promise<void>((resolve, reject) => {
					this.outbid = (busy) =>
						reject(new Error(busy ? 'Another tab is signing in. Close it or try again.' : 'You signed in in another tab.'));
					void promise.then(resolve);
				})
			: promise;
		// Queued before the others hear of it, so that it is first when the lock goes free.
		this.enqueue();
		this.hooks.taking('moving');
		this.tabs!.channel.postMessage({
			type: 'take',
			from: this.id,
			at: this.askedAt,
			...(how.anyway || how.signIn ? { anyway: true } : {}),
			...(how.reclaim === undefined ? {} : { reclaim: how.reclaim })
		});
		this.answerWithin(ANSWER_WITHIN);
		return result;
	}

	/** Not after all: the owner goes on, and this tab waits. */
	cancel(): void {
		if (this.owns || !this.wanted) return;
		this.withdraw();
	}

	/** Gives the lock up: the client is closed. */
	release(): void {
		this.stopTimers();
		this.queued?.abort();
		this.queued = undefined;
		const held = this.held;
		this.held = undefined;
		this.wanted = undefined;
		this.ready = false;
		this.handing = false;
		this.asked = false;
		this.askedAt = 0;
		this.pressedAt = 0;
		held?.release();
	}

	private want(): Promise<void> {
		let resolve!: () => void;
		const promise = new Promise<void>((r) => (resolve = r));
		this.wanted = { promise, resolve };
		return promise;
	}

	private enqueue() {
		if (this.queued) return;
		const queued = new AbortController();
		this.queued = queued;
		this.request({ signal: queued.signal }, queued);
	}

	private answerWithin(ms: number) {
		clearTimeout(this.timers.answer);
		this.timers.answer = setTimeout(() => this.steal(), ms);
	}

	/** Takes this tab's ask back; it keeps its place in the queue. */
	private withdraw(state: TakeState = 'idle') {
		clearTimeout(this.timers.answer);
		delete this.timers.answer;
		this.asked = false;
		this.askedAt = 0;
		this.hooks.taking(state);
	}

	private steal() {
		if (this.owns || !this.wanted) return;
		this.queued?.abort();
		this.queued = undefined;
		this.asked = true;
		this.request({ steal: true });
	}

	private request(options: LockOptions, queued?: AbortController) {
		let mine: Held | undefined;
		this.tabs!.locks
			.request(OWNER_LOCK, options, () => {
				// Given up on (too late to abort it): the next in the queue gets it.
				if (queued && queued !== this.queued) return Promise.resolve();
				return new Promise<void>((release) => {
					mine = { release };
					this.granted(mine);
				});
			})
			.catch(() => {
				// Aborted while queued (nothing to do), or taken from this tab.
				if (mine && this.held === mine) this.stolen();
			});
	}

	private granted(held: Held) {
		this.queued = undefined;
		this.held = held;
		clearTimeout(this.timers.answer);
		delete this.timers.answer;
		if (!this.asked && this.shown) this.timers.grace = setTimeout(() => this.start(), GRACE);
		else this.start();
	}

	private start() {
		this.stopTimers();
		this.ready = true;
		this.show(false);
		this.hooks.taking('idle');
		this.wanted?.resolve();
	}

	private stolen() {
		const running = this.ready || this.handing;
		this.stopTimers();
		this.held = undefined;
		this.ready = false;
		this.handing = false;
		this.asked = false;
		this.askedAt = 0;
		this.pressedAt = 0;
		if (running) {
			this.wanted = undefined;
			this.show(true);
			this.hooks.lost();
		} else {
			// Still in the grace: the owner had only reloaded.
			this.show(true);
			this.enqueue();
		}
	}

	private heard(message: TabMessage) {
		if (message.type !== 'take') {
			// Too late: the ask was given up, or this tab has the lock (the owner was frozen).
			if (message.to !== this.id || !this.asked || this.held) return;
			if (message.type === 'keep') return this.yieldSignIn(message.signingIn);
			if (!message.unsent) return this.answerWithin(HAND_OVER_WITHIN);
			// The person decides: nothing is taken by force, and the owner may still reload.
			this.show(true);
			this.withdraw(message.unsent);
			return;
		}
		if (!this.held) {
			this.giveWay(message.at, message.from);
			return;
		}
		const answer = { from: this.id, to: message.from };
		if (message.at === Number.MAX_SAFE_INTEGER && this.hooks.signingIn?.()) {
			this.tabs!.channel.postMessage({ type: 'keep', ...answer, signingIn: true });
			return;
		}
		if (message.reclaim !== undefined && this.pressedAt > message.reclaim) {
			this.tabs!.channel.postMessage({ type: 'keep', ...answer });
			return;
		}
		if (this.ready) {
			const unsent = message.anyway ? undefined : this.hooks.unsent();
			this.tabs!.channel.postMessage({ type: 'ack', ...answer, ...(unsent ? { unsent } : {}) });
			if (unsent) return;
			// Once: the second asker waits in the queue.
			this.ready = false;
			this.handing = true;
			this.show(true);
			this.hooks.handOver();
			return;
		}
		this.tabs!.channel.postMessage({ type: 'ack', ...answer });
		if (this.timers.grace) {
			// Nothing has started: the lock goes on to whoever asked, and this tab waits again.
			this.stopTimers();
			const held = this.held;
			this.held = undefined;
			held.release();
			this.enqueue();
		}
	}

	/** Another tab asked later than this one: this one goes behind it in the queue, so that the
	 * asker is first when the lock goes free. */
	private giveWay(at: number, from: string) {
		// Asked in the same millisecond: one of the two, by name.
		if (!this.wanted) return;
		if (at < this.askedAt || (at === this.askedAt && from < this.id)) {
			// This one goes first. The other must not take it by force later.
			this.tabs!.channel.postMessage({ type: 'keep', from: this.id, to: from });
			return;
		}
		// Also takes away a warning that is shown.
		if (at === this.askedAt) this.yieldSignIn();
		else this.withdraw();
		if (!this.queued) return;
		this.queued.abort();
		this.queued = undefined;
		this.enqueue();
	}

	/** Withdraws; a sign-in that another one goes before fails. */
	private yieldSignIn(busy = false) {
		if (this.askedAt === Number.MAX_SAFE_INTEGER) this.outbid?.(busy);
		this.withdraw();
	}

	private show(value: boolean) {
		if (this.shown === value) return;
		this.shown = value;
		this.hooks.elsewhere(value);
	}

	private stopTimers() {
		for (const t of Object.values(this.timers)) clearTimeout(t);
		this.timers = {};
	}
}
