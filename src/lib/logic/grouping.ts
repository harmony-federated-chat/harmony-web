// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Message } from '../backend/types';

export type TimelineItem =
	| { kind: 'day'; key: string; timestamp: number }
	| { kind: 'group'; key: string; authorId: Id; messages: Message[] }
	| { kind: 'call'; key: string; timestamp: number; text: string };

/** An ended call shown in the timeline at its start (harmony-voice §3.4). */
export interface CallLine {
	id: string;
	timestamp: number;
	text: string;
}

export const GROUP_GAP_MS = 7 * 60 * 1000;

function dayKey(ts: number): string {
	const d = new Date(ts);
	return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * Turns an ordered message list into day separators and author groups. A
 * group continues while the author, the day and the time gap stay the same
 * and the next message is not a reply.
 */
export function groupTimeline(messages: Message[], gapMs = GROUP_GAP_MS, calls: CallLine[] = []): TimelineItem[] {
	const items: TimelineItem[] = [];
	let lastDay = '';
	let current = null as Extract<TimelineItem, { kind: 'group' }> | null;
	let prev: Message | null = null;
	const waiting = [...calls].sort((a, b) => a.timestamp - b.timestamp);
	const day = (ts: number) => {
		if (dayKey(ts) !== lastDay) {
			items.push({ kind: 'day', key: 'day:' + dayKey(ts), timestamp: ts });
			lastDay = dayKey(ts);
			current = null;
		}
	};
	/** The call lines that began before `ts` (all of them when it is infinite). */
	const callsBefore = (ts: number) => {
		while (waiting.length > 0 && waiting[0].timestamp <= ts) {
			const c = waiting.shift()!;
			day(c.timestamp);
			items.push({ kind: 'call', key: 'call:' + c.id, timestamp: c.timestamp, text: c.text });
			current = null;
		}
	};
	for (const m of messages) {
		callsBefore(m.createdAt);
		day(m.createdAt);
		const continues =
			current !== null &&
			prev !== null &&
			prev.authorId === m.authorId &&
			!m.replyTo &&
			m.createdAt - prev.createdAt <= gapMs;
		if (continues && current) {
			current.messages.push(m);
		} else {
			current = { kind: 'group', key: 'group:' + m.id, authorId: m.authorId, messages: [m] };
			items.push(current);
		}
		prev = m;
	}
	callsBefore(Infinity);
	return items;
}
