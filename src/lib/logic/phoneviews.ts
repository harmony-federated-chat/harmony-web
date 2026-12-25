// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The lists of the phone's Threads and Search tabs. */
import type { Message, ThreadInfo } from '../backend/types';
import { clockTime, languages } from './time';

export interface ThreadEntry {
	thread: ThreadInfo;
	channelName: string;
}

/** The active threads of the channels of a community, the one with the newest activity first. */
export function communityThreads(
	channels: { id: string; name: string }[],
	threadsOf: (channel: string) => ThreadInfo[],
	archived: (t: ThreadInfo) => boolean
): ThreadEntry[] {
	return channels
		.flatMap((c) => threadsOf(c.id).filter((t) => !archived(t)).map((thread) => ({ thread, channelName: c.name })))
		.sort((a, b) => b.thread.lastActivity - a.thread.lastActivity);
}

export interface MessageHit {
	message: Message;
	conversationId: string;
	/** Where it is: the channel, thread or conversation name. */
	label: string;
	/** The message as it reads: what was searched. */
	text: string;
}

/** A text with the case taken out of it, as long as `toLowerCase` makes it. Greek's last sigma
 * has a shape of its own, so a word typed in capitals would not be found inside a longer one. */
const fold = (s: string) => s.toLowerCase().replaceAll('ς', 'σ');

/** The loaded messages that contain the query (no case), newest first. There is no server-side
 * message search yet, so this covers what the client has loaded. */
export function searchMessages(
	conversations: { id: string; label: string; messages: Message[] }[],
	query: string,
	limit = 50,
	textOf: (m: Message) => string = (m) => m.content
): MessageHit[] {
	const q = fold(query.trim());
	if (!q) return [];
	return conversations
		.flatMap((c) =>
			c.messages
				.filter((m) => m.delivery === 'sent')
				.map((message) => ({ message, conversationId: c.id, label: c.label, text: textOf(message) }))
				.filter((h) => fold(h.text).includes(q))
		)
		.sort((a, b) => b.message.createdAt - a.message.createdAt)
		.slice(0, limit);
}

/** A long text cut around the first match. */
export function snippet(text: string, query: string, width = 40): string {
	if (text.length <= width * 2) return text;
	const at = Math.max(0, fold(text).indexOf(fold(query.trim())));
	const from = Math.max(0, at - width);
	const to = Math.min(text.length, at + query.length + width);
	return (from > 0 ? '...' : '') + text.slice(from, to) + (to < text.length ? '...' : '');
}

/** A text in pieces, the query's occurrences apart, to be marked by elements around text. */
export function markParts(text: string, query: string): { text: string; mark: boolean }[] {
	const q = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	if (!q) return [{ text, mark: false }];
	// Splitting at a captured pattern puts the matches at the odd places.
	return text
		.split(new RegExp(`(${q})`, 'giu'))
		.map((part, i) => ({ text: part, mark: i % 2 === 1 }))
		.filter((p) => p.text);
}

/** When a hit was written: the time today, else the date. */
export function whenLabel(at: number, now: number): string {
	const d = new Date(at);
	return d.toDateString() === new Date(now).toDateString()
		? clockTime(at)
		: d.toLocaleDateString(languages(), { day: 'numeric', month: 'short', year: 'numeric' });
}
