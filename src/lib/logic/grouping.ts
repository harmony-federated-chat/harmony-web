// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import type { Id, Message, ParticipantChange } from '../backend/types';

export type TimelineItem =
	| { kind: 'day'; key: string; timestamp: number }
	| { kind: 'group'; key: string; authorId: Id; messages: Message[] }
	/** Messages in a row that the reader does not want to see, as one line. */
	| { kind: 'blocked'; key: string; messages: Message[] }
	| { kind: 'call'; key: string; timestamp: number; text: string; people?: boolean };

/** An ended call shown in the timeline at its start (harmony-voice §3.4), or a change of a group
 * DM's people (`people`). */
export interface CallLine {
	id: string;
	timestamp: number;
	text: string;
	people?: boolean;
}

/** Who can read a group DM from now on and who no longer can, in words. */
export function participantText(change: ParticipantChange, me: Id, name: (id: Id) => string): string {
	const say = (ids: Id[], one: string, many: string) => {
		if (ids.length === 0) return [];
		const names = [...ids.filter((i) => i !== me).map(name), ...(ids.includes(me) ? ['you'] : [])];
		const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
		const text = `${who} ${names.length > 1 || ids[0] === me ? many : one}`;
		return [ids.includes(me) && names.length === 1 ? 'Y' + text.slice(1) : text];
	};
	return [
		...say(change.added, 'was added to this chat.', 'were added to this chat.'),
		...say(change.removed, 'is no longer in this chat.', 'are no longer in this chat.')
	].join(' ');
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
export function groupTimeline(messages: Message[], gapMs = GROUP_GAP_MS, calls: CallLine[] = [], hidden: (m: Message) => boolean = () => false): TimelineItem[] {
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
			items.push({ kind: 'call', key: 'call:' + c.id, timestamp: c.timestamp, text: c.text, ...(c.people ? { people: true } : {}) });
			current = null;
		}
	};
	for (const m of messages) {
		callsBefore(m.createdAt);
		day(m.createdAt);
		if (hidden(m)) {
			const last = items.at(-1);
			if (last?.kind === 'blocked') last.messages.push(m);
			else items.push({ kind: 'blocked', key: 'blocked:' + m.id, messages: [m] });
			current = null;
			continue;
		}
		const continues =
			current !== null &&
			prev !== null &&
			prev.authorId === m.authorId &&
			prev.webhook === m.webhook &&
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
