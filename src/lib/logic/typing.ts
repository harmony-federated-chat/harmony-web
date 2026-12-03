// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id } from '../backend/types';

export class TypingTracker {
	private entries = new Map<string, number>();
	constructor(private timeoutMs = 6000) {}

	private key(conversationId: Id, userId: Id) {
		return conversationId + '\u0000' + userId;
	}

	note(conversationId: Id, userId: Id, now: number) {
		this.entries.set(this.key(conversationId, userId), now);
	}

	clear(conversationId: Id, userId: Id) {
		this.entries.delete(this.key(conversationId, userId));
	}

	who(conversationId: Id, now: number): Id[] {
		const prefix = conversationId + '\u0000';
		const out: Id[] = [];
		for (const [k, at] of this.entries) {
			if (now - at >= this.timeoutMs) this.entries.delete(k);
			else if (k.startsWith(prefix)) out.push(k.slice(prefix.length));
		}
		return out;
	}

	/** Time at which the earliest live entry expires, for scheduling a refresh. */
	nextExpiry(now: number): number | undefined {
		let min: number | undefined;
		for (const at of this.entries.values()) {
			const exp = at + this.timeoutMs;
			if (exp > now && (min === undefined || exp < min)) min = exp;
		}
		return min;
	}
}

/** Limits how often the client announces that the user is typing. */
export class TypingThrottle {
	private last = new Map<Id, number>();
	constructor(private intervalMs = 3000) {}
	shouldSend(conversationId: Id, now: number): boolean {
		const prev = this.last.get(conversationId);
		if (prev !== undefined && now - prev < this.intervalMs) return false;
		this.last.set(conversationId, now);
		return true;
	}
}

export function typingLabel(names: string[]): string {
	if (names.length === 0) return '';
	if (names.length === 1) return `${names[0]} is typing…`;
	if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
	if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]} are typing…`;
	return 'Several people are typing…';
}
