// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** Threads, forum posts and announcement channels (desktop `threads.rs`, `app/dialogs.rs`): the
 * threads of the channels looked at, the dialogs to start one or write a post, and what the
 * account may do. The messages of a thread are a conversation of their own, keyed by the
 * thread's id, so the timeline and the composer work on it like on a channel. The widgets are
 * in `components/`. */

import { plainText } from '../logic/errors';
import { messageName } from '../logic/optimistic';
import type { BackendEvent, Id, Message, ThreadEdit, ThreadInfo } from '../backend/types';
import { resolve } from '../logic/mentions';
import { expandShortcodes } from '../logic/expressions';
import { Threads, canEditThread, isArchived } from '../logic/threads.svelte';
import type { AppState } from './app.svelte';

const message = plainText;

interface Form {
	busy: boolean;
	error: string | null;
}

export class ThreadState {
	list = new Threads();
	/** The list of a channel includes archived threads. */
	showArchived = $state<Record<Id, boolean>>({});
	/** "Start a thread" on a message: the name being typed. */
	starting = $state<(Form & { channel: Id; message: Id; name: string }) | null>(null);
	/** "New post" in a forum. */
	posting = $state<(Form & { channel: Id; title: string; body: string; files: File[]; sent?: { key: string; nonce: string } }) | null>(null);
	/** "Delete this thread?" */
	deleting = $state<{ channel: Id; thread: Id } | null>(null);
	/** The channels whose first page is on its way. */
	private asked = new Set<Id>();

	constructor(private app: AppState) {}

	private get backend() {
		return this.app.backend;
	}

	// --- what the account may do (desktop `Chat::can_*_thread*`) -----------------------------

	private perms(channel: Id) {
		const community = this.app.communityOf(channel);
		return community ? this.app.permsOf(community) : undefined;
	}

	canCreate(channel: Id): boolean {
		return !!this.perms(channel)?.createThreads;
	}

	canManage(channel: Id): boolean {
		return !!this.perms(channel)?.manageThreads;
	}

	canSend(channel: Id): boolean {
		return !!this.perms(channel)?.sendInThreads;
	}

	/** Whether this account may rename, archive, lock or delete the thread. */
	canEdit(t: ThreadInfo): boolean {
		return canEditThread(t.ownerId, this.app.meId ?? '', this.canManage(t.channelId));
	}

	/** What a channel holds; DMs and unknown channels are text. */
	kindOf(channel: Id): 'text' | 'announcement' | 'forum' {
		for (const s of Object.values(this.app.structure)) {
			const c = s.channels.find((x) => x.id === channel);
			if (c) return !c.kind || c.kind === 'voice' ? 'text' : c.kind;
		}
		return 'text';
	}

	/** Whether the account may write top-level messages in the channel: announcement channels
	 * need `POST_ANNOUNCEMENTS`, forums take no top-level messages (§2.18.5, §2.18.6). */
	canPostIn(channel: Id): boolean {
		const kind = this.kindOf(channel);
		if (kind === 'forum') return false;
		if (kind === 'announcement') return !!this.perms(channel)?.postAnnouncements;
		return true;
	}

	/** Whether the thread can be written in (not archived, locked or forbidden: archived ones
	 * come back on a reply). */
	canWriteIn(t: ThreadInfo): boolean {
		return this.canSend(t.channelId) && (!t.locked || this.canManage(t.channelId));
	}

	isArchived(t: ThreadInfo): boolean {
		return isArchived(t, Date.now());
	}

	// --- loading ------------------------------------------------------------------------------

	/** The first page of a channel's threads, once (and again with `force`). */
	async load(channel: Id, force = false): Promise<boolean> {
		if ((this.list.loaded(channel) && !force) || this.asked.has(channel)) return true;
		this.asked.add(channel);
		try {
			// A channel the account cannot list threads of just has none to show.
			this.list.setList(channel, await this.backend.threads(channel));
			return true;
		} catch {
			if (!this.list.loaded(channel)) this.list.setList(channel, []);
			return false;
		} finally {
			this.asked.delete(channel);
		}
	}

	/** "Load more" at the end of a channel's list. */
	async more(channel: Id) {
		const before = this.list.nextCursor(channel);
		if (before === undefined) return;
		try {
			this.list.append(channel, await this.backend.threads(channel, before));
		} catch (e) {
			this.app.error = message(e);
		}
	}

	/** A thread by id, loading its channel's list when it is not known yet. */
	async ensure(channel: Id, id: Id): Promise<ThreadInfo | undefined> {
		if (!this.list.get(channel, id)) await this.load(channel, true);
		return this.list.get(channel, id);
	}

	// --- forms --------------------------------------------------------------------------------

	askStart(channel: Id, messageId: Id) {
		this.starting = { channel, message: messageId, name: '', busy: false, error: null };
	}

	askPost(channel: Id) {
		this.posting = { channel, title: '', body: '', files: [], busy: false, error: null };
	}

	/** Starts the thread named in the dialog; returns it. */
	async start(): Promise<ThreadInfo | undefined> {
		const f = this.starting;
		if (!f || f.busy) return undefined;
		const name = f.name.trim();
		if (!name) {
			f.error = 'Give the thread a name.';
			return undefined;
		}
		f.busy = true;
		f.error = null;
		try {
			const t = await this.backend.startThread(f.channel, f.message, name);
			this.list.upsertEvent(t);
			this.starting = null;
			return t;
		} catch (e) {
			f.error = message(e);
			f.busy = false;
			return undefined;
		}
	}

	/** Writes the post of the dialog; returns it. */
	async post(): Promise<ThreadInfo | undefined> {
		const f = this.posting;
		if (!f || f.busy) return undefined;
		const title = f.title.trim();
		await this.app.loadForShortcodes(f.channel, f.body);
		const resolved = resolve(f.body.trim(), this.app.mentionables(f.channel), this.app.channelRefs(f.channel));
		const text = expandShortcodes(resolved.text, this.app.pickerEmoji(f.channel));
		if (!title || !text) {
			f.error = 'A post needs a title and a first message.';
			return undefined;
		}
		for (const [i, file] of f.files.entries()) {
			const why = this.app.mayAttach(f.channel, i, file.size);
			if (why) {
				f.error = why;
				return undefined;
			}
		}
		f.busy = true;
		f.error = null;
		// The same post again keeps its name, so that a lost answer does not post it twice (§2.9.1).
		const key = JSON.stringify([title, text, f.files.map((x) => [x.name, x.size, x.lastModified])]);
		if (f.sent?.key !== key) f.sent = { key, nonce: messageName() };
		const { nonce } = f.sent;
		try {
			// One after another, as for a message.
			const attachments = [];
			for (const x of f.files) attachments.push(await this.backend.uploadAttachment(f.channel, x));
			const t = await this.backend.createForumPost(f.channel, title, {
				content: text,
				attachments,
				mentions: { users: resolved.users, roles: resolved.roles, everyone: resolved.everyone },
				nonce
			});
			this.list.upsertEvent(t);
			this.posting = null;
			return t;
		} catch (e) {
			f.error = message(e);
			f.busy = false;
			return undefined;
		}
	}

	async update(t: ThreadInfo, edit: ThreadEdit) {
		try {
			this.list.upsertEvent(await this.backend.updateThread(t.channelId, t.id, edit));
		} catch (e) {
			this.app.error = message(e);
		}
	}

	/** Deletes the thread the confirmation names; returns its channel when done. */
	async confirmDelete(): Promise<Id | undefined> {
		const d = this.deleting;
		if (!d) return undefined;
		this.deleting = null;
		try {
			await this.backend.deleteThread(d.channel, d.thread);
			this.list.remove(d.channel, d.thread);
			return d.channel;
		} catch (e) {
			this.app.error = message(e);
			return undefined;
		}
	}

	// --- live ---------------------------------------------------------------------------------

	onEvent(e: BackendEvent) {
		if (e.type === 'thread.changed') this.list.upsertEvent(e.thread);
		else if (e.type === 'thread.removed') this.list.remove(e.channelId, e.threadId);
		else if (e.type === 'thread.read') this.list.setRead(e.threadId, e.lastRead, e.mentions);
	}

	/** A message of a thread arrived; tells the host when it counts as read. */
	onMessage(m: Message, open: boolean, quiet = false) {
		const mark = this.list.onMessage(m, this.app.meId ?? '', open, quiet);
		if (mark) void this.backend.markRead(m.conversationId, m.id).catch(() => {});
	}

	/** The open thread's newest message was shown: reads it, once. */
	read(threadId: Id, last: Id) {
		if (this.list.markRead(threadId, last)) void this.backend.markRead(threadId, last).catch(() => {});
	}
}
