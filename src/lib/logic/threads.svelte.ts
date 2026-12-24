// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Threads, forum posts and announcement channels (harmony-chat §2.18): what the client knows
// about the threads of the channels looked at. Port of the desktop's `threads.rs`. The messages
// of a thread are a conversation of their own (`AppState.conversations[thread.id]`), so the open
// thread is not kept here.
import type { Id, Message, ThreadEdit, ThreadInfo } from '../backend/types';

/** How many threads the host sends per page (spec §5.17); a full page means there may be more. */
export const PAGE_SIZE = 50;

/** Whether `me` may rename, archive or delete a thread: its owner, or `MANAGE_THREADS`. */
export const canEditThread = (owner: Id, me: Id, manage: boolean): boolean => manage || owner === me;

/** The edit that renames a thread to `typed`: trimmed, 1 to 100 characters, and changed. */
export function renameEdit(current: string, typed: string): ThreadEdit | null {
	const name = typed.trim();
	const n = [...name].length;
	return n >= 1 && n <= 100 && name !== current ? { name } : null;
}

/** Archived by a member, or by inactivity (hosts don't push the latter, §2.18.4). */
export const isArchived = (t: ThreadInfo, now: number): boolean =>
	t.archived || now - t.lastActivity > t.autoArchiveMinutes * 60_000;

/** Whether the thread has messages the member has not read. */
export const isUnread = (t: ThreadInfo): boolean => t.lastMessage !== undefined && t.lastMessage !== t.lastRead;

/** Replies shown: a forum post starts with its first message, which is no reply. */
export const replyCount = (t: ThreadInfo): number => (t.origin ? t.messageCount : Math.max(0, t.messageCount - 1));

/** "No replies yet", "1 reply", "n replies". */
export function replies(n: number): string {
	return n === 0 ? 'No replies yet' : n === 1 ? '1 reply' : `${n} replies`;
}

export class Threads {
	private byChannel = $state<Record<Id, ThreadInfo[]>>({});
	/** Per channel: the `before` cursor of the next page, when the last page was full. */
	private cursor = $state<Record<Id, number>>({});
	/** Threads added or changed by events and answers, which a list fetched earlier may lack. */
	private fresh = new Set<Id>();

	/** Replaces the list of a channel with what the host sent (read positions included). */
	setList(channel: Id, list: ThreadInfo[]) {
		this.setCursor(channel, list);
		// A thread that came through an event while the list was on its way is not lost to it.
		const kept = (this.byChannel[channel] ?? []).filter((t) => this.fresh.has(t.id) && !list.some((x) => x.id === t.id));
		this.byChannel[channel] = [...list, ...kept];
	}

	private setCursor(channel: Id, page: ThreadInfo[]) {
		if (page.length >= PAGE_SIZE) this.cursor[channel] = Math.min(...page.map((t) => t.lastActivity));
		else delete this.cursor[channel];
	}

	/** Adds an older page to the list (no duplicates) and moves the cursor. */
	append(channel: Id, page: ThreadInfo[]) {
		this.setCursor(channel, page);
		const list = (this.byChannel[channel] ??= []);
		for (const t of page) if (!list.some((x) => x.id === t.id)) list.push(t);
	}

	/** The `before` of the next page of the channel's threads; `undefined` when all are loaded. */
	nextCursor(channel: Id): number | undefined {
		return this.cursor[channel];
	}

	/** Whether the channel's threads were asked for. */
	loaded(channel: Id): boolean {
		return channel in this.byChannel;
	}

	/** Adds or replaces one thread, read position included (an answer of the host). */
	upsert(info: ThreadInfo) {
		this.fresh.add(info.id);
		const list = (this.byChannel[info.channelId] ??= []);
		const at = list.findIndex((t) => t.id === info.id);
		if (at < 0) list.push(info);
		else list[at] = info;
	}

	/** A thread event: the read position is not in it, so what is known stays. */
	upsertEvent(info: ThreadInfo) {
		const old = this.get(info.channelId, info.id);
		if (old) {
			info = { ...info, lastRead: old.lastRead, mentionCount: old.mentionCount };
			if (old.lastRead === undefined) delete info.lastRead;
		}
		this.upsert(info);
	}

	remove(channel: Id, id: Id) {
		this.fresh.delete(id);
		const list = this.byChannel[channel];
		if (list) this.byChannel[channel] = list.filter((t) => t.id !== id);
	}

	/** The threads of a channel, newest activity first. */
	of(channel: Id): ThreadInfo[] {
		return [...(this.byChannel[channel] ?? [])].sort((a, b) => b.lastActivity - a.lastActivity);
	}

	/** Threads not archived, by a member or by inactivity. */
	active(channel: Id, now: number): ThreadInfo[] {
		return this.of(channel).filter((t) => !isArchived(t, now));
	}

	archived(channel: Id, now: number): ThreadInfo[] {
		return this.of(channel).filter((t) => isArchived(t, now));
	}

	get(channel: Id, id: Id): ThreadInfo | undefined {
		return this.byChannel[channel]?.find((t) => t.id === id);
	}

	/** A thread by id, whatever its channel. */
	find(id: Id): ThreadInfo | undefined {
		for (const list of Object.values(this.byChannel)) {
			const t = list.find((x) => x.id === id);
			if (t) return t;
		}
		return undefined;
	}

	/** The thread started from a message. */
	ofMessage(channel: Id, id: Id): ThreadInfo | undefined {
		return this.byChannel[channel]?.find((t) => t.origin === id);
	}

	/** How many threads of the channel have unread messages. */
	unreadIn(channel: Id): number {
		return this.of(channel).filter(isUnread).length;
	}

	/**
	 * A message of a thread arrived (or was sent here). Returns whether to mark it read on the
	 * host: the thread is open, or the message is our own (else the next list load shows it
	 * unread). A `quiet` one (from a blocked person) leaves a read thread read, here only.
	 */
	onMessage(m: Message, me: Id, open: boolean, quiet = false): boolean {
		const info = this.find(m.conversationId);
		if (!info) return false;
		if (quiet && !isUnread(info)) info.lastRead = m.id;
		if (info.lastMessage !== m.id) info.messageCount += 1;
		info.lastActivity = Math.max(info.lastActivity, m.createdAt);
		info.lastMessage = m.id;
		const mine = m.authorId === me;
		if (mine || open) {
			info.lastRead = m.id;
			info.mentionCount = 0;
		}
		return mine || open;
	}

	/** The thread's messages were read up to `last` (loading the open thread). Returns whether
	 * the host is to be told. */
	markRead(id: Id, last: Id): boolean {
		const info = this.find(id);
		if (!info || info.lastRead === last) return false;
		info.lastRead = last;
		info.mentionCount = 0;
		return true;
	}

	setRead(id: Id, lastRead: Id | null, mentions: number) {
		const t = this.find(id);
		if (!t) return;
		if (lastRead) t.lastRead = lastRead;
		else delete t.lastRead;
		t.mentionCount = mentions;
	}
}
