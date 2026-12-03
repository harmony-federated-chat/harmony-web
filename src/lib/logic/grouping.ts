// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Message } from '../backend/types';

export type TimelineItem =
	| { kind: 'day'; key: string; timestamp: number }
	| { kind: 'group'; key: string; authorId: Id; messages: Message[] };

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
export function groupTimeline(messages: Message[], gapMs = GROUP_GAP_MS): TimelineItem[] {
	const items: TimelineItem[] = [];
	let lastDay = '';
	let current: Extract<TimelineItem, { kind: 'group' }> | null = null;
	let prev: Message | null = null;
	for (const m of messages) {
		const day = dayKey(m.createdAt);
		if (day !== lastDay) {
			items.push({ kind: 'day', key: 'day:' + day, timestamp: m.createdAt });
			lastDay = day;
			current = null;
		}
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
	return items;
}
