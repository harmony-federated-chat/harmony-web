<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { flushSync, tick, type ComponentProps } from 'svelte';
	import { pushState } from '$app/navigation';
	import type { Attachment, Message } from '../backend/types';
	import { useApp } from '../state/context';
	import { focusAtEnd, paneField, touchScreen } from '../field';
	import { blockedLine, focusShown, showLabel } from '../logic/blocks';
	import { hasReacted, reactionCount, reactionKey } from '../logic/reactions';
	import { MAX_PREVIEW_BYTES, isImage, previewFrame, uploaded } from '../logic/files';
	import { formatBytes } from '../logic/text';
	import { emojiLabel, parseToken } from '../logic/expressions';
	import Avatar from './Avatar.svelte';
	import EmojiPicker from './EmojiPicker.svelte';
	import { nameColor } from '../logic/members';
	import { popPanel } from '../logic/pop-menu';
	import ExprPicture from './ExprPicture.svelte';
	import DeviceNote from './DeviceNote.svelte';
	import Icon from './Icon.svelte';
	import Markdown from './Markdown.svelte';
	import ImageViewer from './ImageViewer.svelte';
	import InviteCard from './InviteCard.svelte';
	import KeyWait from './KeyWait.svelte';
	import { inviteKey } from '../logic/invite-card';
	import MessageSheet from './MessageSheet.svelte';

	let {
		message,
		compact,
		replied,
		onshowreplied,
		onjump
	}: {
		message: Message;
		/** Continuation of a group: no avatar or name. */
		compact: boolean;
		replied?: Message;
		/** Set when the quoted message is hidden: shows it. */
		onshowreplied?: () => void;
		onjump: (id: string) => void;
	} = $props();

	const app = useApp();
	/** Who wrote it as shown in its place: a persona there, or the account. */
	const author = $derived(message.webhook ? { name: message.webhook, picture: undefined, seed: message.authorId } : app.shownAt(message.conversationId, message.authorId));
	import { page } from '$app/state';
	import { threadPath } from '../logic/routes';
	import { isUnread, replies, replyCount } from '../logic/threads.svelte';
	import { clockTime, dateAndTime } from '../logic/time';
	const mine = $derived(message.authorId === app.me?.id);
	const community = $derived(app.communityOf(message.conversationId));
	/** The author's role colour in the community; a conversation has no roles, a webhook no member. */
	const color = $derived.by(() => {
		const r = !compact && !message.webhook && community ? app.roster[community] : undefined;
		return r && nameColor(r.roles, r.members, message.authorId);
	});
	const quick = $derived(app.quickReactions(message.conversationId));
	const sticker = $derived(message.sticker && community ? app.pickerStickers(message.conversationId).find((x) => x.id === message.sticker) : undefined);

	let picker = $state(false);
	/** The sheet of a long press: an entry of the browser's history, so that Back closes it. */
	const sheetKey = $props.id();
	const sheet = $derived(page.state.sheet === sheetKey);
	let sheetPicker = $state(false);
	let dialog: MessageSheet | undefined = $state();

	function openSheet() {
		sheetPicker = false;
		pushState('', { sheet: sheetKey });
	}
	/** A half-finished edit is the app's, so that it comes along when the chat moves. */
	const editKey = $derived(`${message.conversationId}/${message.id}`);
	const edit = $derived(app.edits[editKey]);
	const editing = $derived(edit !== undefined);
	const draft = $derived(edit?.draft ?? '');
	/** The picture shown full size (the viewer). */
	let viewing = $state<Attachment | null>(null);
	const pinned = $derived(app.isPinned(message.conversationId, message.id));
	const inChannel = $derived(message.delivery === 'sent' && !message.inThread);
	const canPin = $derived(inChannel && (!community || app.permsOf(community).pinMessages));
	// Threads (desktop `view_threads::thread_link`, `start_button`).
	const channelId = $derived(message.conversationId);
	const thread = $derived(message.inThread ? undefined : app.threads.list.ofMessage(channelId, message.id));
	const canStartThread = $derived(
		message.delivery === 'sent' && !message.inThread && !thread && !!community && app.threads.canCreate(channelId) && app.threads.kindOf(channelId) !== 'forum'
	);

	function startEdit() {
		app.startEdit(editKey, message.content, message.conversationId);
		picker = false;
	}

	let saving = $state(false);
	let root: HTMLDivElement | undefined = $state();

	function reply() {
		app.setReply(message.conversationId, message.id);
		paneField(root)?.focus();
	}

	/** Back to the text field, once the one that edited is gone. */
	function stopEdit() {
		delete app.edits[editKey];
		// On a phone that would bring the keyboard up again.
		if (!touchScreen()) paneField(root)?.focus();
	}

	/** The field stays open until the server has the edit: a refused one keeps its text. */
	async function saveEdit() {
		const text = draft.trim();
		if (saving) return;
		if (!text || text === app.mentionText(message.content, message.conversationId)) {
			stopEdit();
			return;
		}
		saving = true;
		const saved = await app.edit(message.conversationId, message.id, text, edit?.picks);
		saving = false;
		if (saved) stopEdit();
	}

	function onEditKey(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
			e.preventDefault();
			void saveEdit();
		} else if (e.key === 'Escape') {
			stopEdit();
		}
	}

	function closeSheet() {
		history.back();
	}

	/** Runs one of the sheet's actions: the sheet goes first, so that a field can take the focus,
	 * while the tap that asked still counts for a phone's keyboard. */
	function fromSheet(run: () => void) {
		dialog?.close();
		run();
		flushSync();
		closeSheet();
	}

	function react(emoji: string, tag?: string) {
		picker = false;
		void app.react(message.conversationId, message.id, emoji, tag);
	}

	const pending = $derived(message.delivery === 'pending');
	const actionable = $derived(!pending && message.delivery !== 'failed' && message.delivery !== 'problem' && !editing);

	interface Action {
		/** The accessible name, the tooltip and the words. */
		label: string;
		/** Arrow up in the composer presses this one. */
		edit?: boolean;
		icon: ComponentProps<typeof Icon>['name'];
		run: (e: MouseEvent) => void;
		pressed?: boolean;
		/** A tooltip that says more than the name. */
		hint?: string;
	}
	/** What can be done with the message, after the reactions: the row of buttons and the sheet
	 * of a long press show the same. */
	const actions = $derived.by((): Action[] => {
		const list: Action[] = [{ label: 'Reply', icon: 'reply', run: reply }];
		if (canStartThread) list.push({ label: 'Start thread', icon: 'thread', run: () => app.threads.askStart(channelId, message.id) });
		if (canPin) list.push({ label: pinned ? 'Unpin message' : 'Pin message', icon: 'pin', pressed: pinned, run: () => app.setPinned(message.conversationId, message.id, !pinned) });
		if (mine) {
			list.push({ label: 'Edit message', edit: true, icon: 'edit', run: startEdit });
			list.push({
				label: 'Delete message',
				icon: 'trash',
				hint: 'Delete message (hold Shift to skip the question)',
				run: (e) => app.askDelete(message.conversationId, message.id, e.shiftKey)
			});
		} else if (inChannel && community) {
			if (app.permsOf(community).manageMessages) {
				list.push({ label: 'Delete message', icon: 'trash', run: () => app.askDelete(message.conversationId, message.id, false) });
			}
			list.push({ label: 'Report message', icon: 'alert', run: () => app.manage.openReport(message.conversationId, message.id) });
		}
		return list;
	});

	/** Only in the sheet: a finger selects no text, as it opens the sheet. */
	const copy: Action = { label: 'Copy text', icon: 'copy', run: () => void navigator.clipboard?.writeText(app.textOf(message)).catch(() => {}) };
	const sheetActions = $derived(message.content && message.delivery !== 'problem' ? [actions[0], copy, ...actions.slice(1)] : actions);

	async function showQuote() {
		onshowreplied?.();
		await tick();
		focusShown(`quote-${message.id}`);
	}
</script>

<div
	bind:this={root}
	class="msg"
	class:compact
	class:pending
	id="msg-{message.id}"
	role="article"
	aria-label="Message from {author.name}"
>
	{#if message.replyTo && onshowreplied}
		<div class="reply-blocked">
			<button class="reply-ref" onclick={() => onjump(message.replyTo!)}>
				<Icon name="reply" size={12} />
				<span>{blockedLine(1)}</span>
			</button>
			<button class="linklike" aria-label={showLabel(1)} onclick={showQuote}>Show</button>
		</div>
	{:else if message.replyTo}
		<button class="reply-ref" id="quote-{message.id}" onclick={() => onjump(message.replyTo!)}>
			<Icon name="reply" size={12} />
			{#if replied}
				<strong>{replied.webhook ? app.writerName(replied) : app.shownAt(replied.conversationId, replied.authorId).name}</strong>
				{#if replied.waiting}
					<KeyWait id={replied.id}><span>{app.snippetOf(replied)}</span></KeyWait>
				{:else}
					<span>{app.snippetOf(replied) || 'Attachment'}</span>
				{/if}
			{:else}
				<span>Original message not loaded</span>
			{/if}
		</button>
	{/if}

	<div class="body">
		{#if !compact}
			<Avatar id={author.seed} name={author.name} size={40} picture={author.picture} />
		{:else}
			<time class="gutter-time" datetime={new Date(message.createdAt).toISOString()} title={dateAndTime(message.createdAt)}>
				{clockTime(message.createdAt)}
			</time>
		{/if}
		<div class="content">
			{#if compact && pinned}<span class="pinmark" title="Pinned" aria-label="Pinned">📌</span>{/if}
			{#if !compact}
				<div class="head">
					{#if message.webhook}
						<!-- No account behind it: no profile and no menu. -->
						<strong class="author">{author.name}</strong>
						<span class="hooked" title="Posted by a webhook. It is not encrypted.">Webhook</span>
					{:else}
						<button class="author" class:role-name={!!color} style:--role={color} onclick={(e) => app.openProfile(message.authorId, community, message.conversationId, e.currentTarget.getBoundingClientRect())} oncontextmenu={(e) => (e.preventDefault(), app.manage.openUserMenu(message.authorId, community ?? null, e.clientX, e.clientY, message.conversationId))}>{author.name}</button>
					{/if}
					<time datetime={new Date(message.createdAt).toISOString()} title={dateAndTime(message.createdAt)}>
						{clockTime(message.createdAt)}
					</time>
					{#if pinned}<span class="pinmark" title="Pinned" aria-label="Pinned">📌</span>{/if}
				</div>
			{/if}

			{#if editing}
				<textarea class="input edit" value={draft} oninput={(e) => app.typeEdit(editKey, message.conversationId, e.currentTarget.value, e.currentTarget.selectionStart)} onkeydown={onEditKey} readonly={saving} rows="2" aria-label="Edit message" use:focusAtEnd></textarea>
				<div class="edit-actions">
					<button class="btn primary" disabled={saving} onclick={saveEdit}>Save</button>
					<button class="btn" disabled={saving} onclick={stopEdit}>Cancel</button>
					<small class="hint">Enter to save, Escape to cancel</small>
				</div>
			{:else if message.waiting}
				<div class="text">
					<KeyWait id={message.id}><p class="text problem" title={message.problem}>{message.content}</p></KeyWait>
				</div>
			{:else if message.delivery === 'problem'}
				<!-- Not readable (yet), or rejected: the desktop's `Delivery::Problem`. -->
				<p class="text problem" title={message.problem}>{message.content}</p>
			{:else if message.content}
				<div class="text">
					<Markdown blocks={app.markdown(message.content)} ctx={app.mdContext(message.conversationId, message)} />
					{#if message.editedAt}<span class="edited" title={dateAndTime(message.editedAt)}>(edited)</span>{/if}
				</div>
				{#each app.invitesIn(message.content) as invite (inviteKey(invite))}
					<InviteCard {invite} request={app.isRequest(message.conversationId)} blocked={app.isHidden(message)} />
				{/each}
			{/if}

			{#if message.sticker}
				<div class="sticker">
					{#if community}<ExprPicture {community} id={message.sticker} label={sticker?.name ?? 'sticker'} size={140} />{:else}[sticker]{/if}
				</div>
			{/if}

			{#if message.attachments.length}
				<ul class="attachments" aria-label="Attachments">
					<!-- Not by id alone: the sender chooses the ids, and Svelte wants each key once. -->
					{#each message.attachments as a, i (`${i} ${a.id}`)}
						<li>
							{#if isImage(a.mime)}
								<!-- One that is fetched unasked has its room before it is there. One that failed has its words and button instead, which a small picture's room would cut off. -->
								{@const p = uploaded(a) ? app.preview(a.id) : undefined}
								{@const room = p?.kind !== 'failed' && (a.size <= MAX_PREVIEW_BYTES || p?.kind === 'ready') ? previewFrame(a) : undefined}
								<div class={{ frame: room }} style:width={room && `${room.width}px`} style:aspect-ratio={room?.ratio}>
									{#if p?.kind === 'ready'}
										<button class="thumb" aria-label="View {a.name}" onclick={() => (viewing = a)}>
											<img src={p.url} alt={a.name} />
										</button>
									{:else if p?.kind === 'failed'}
										<span class="chip">
											<span class="fname">{a.name}</span>
											<span class="err">Could not load the picture: {p.error}</span>
											<button class="btn small" onclick={() => app.showImage(message.conversationId, a)}>Try again</button>
										</span>
									{:else}
										<span class="chip">
											<span class="fname">{a.name}</span>
											<small>{formatBytes(a.size)}</small>
											{#if p?.kind === 'loading'}
												<small>Loading...</small>
											{:else if uploaded(a)}
												<button class="btn small" onclick={() => app.showImage(message.conversationId, a)}>Show</button>
											{/if}
										</span>
									{/if}
								</div>
							{:else}
								{@const sv = app.saveState(a.id)}
								<span class="chip">
									<Icon name="file" size={16} />
									<span class="fname">{a.name}</span>
									<small>{formatBytes(a.size)}</small>
									{#if uploaded(a)}
										{#if sv?.kind === 'saving'}
											<small>Downloading...</small>
										{:else if sv?.kind === 'saved'}
											<small>Saved</small>
										{:else}
											{#if sv?.kind === 'failed'}<span class="err">Failed: {sv.error}</span>{/if}
											<button class="btn small" onclick={() => app.saveFile(message.conversationId, a)}>{sv?.kind === 'failed' ? 'Try again' : 'Save'}</button>
										{/if}
									{/if}
								</span>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			{#if thread && community}
				<a class="thread-link" href={threadPath(community, thread.channelId, thread.id)} onclick={(e) => { e.preventDefault(); app.openThread(thread); }}>
					<Icon name="thread" size={13} />
					<strong>{thread.name}</strong>
					<span>· {replies(replyCount(thread))}</span>
					{#if isUnread(thread)}<span class="dot" aria-label="New messages"></span>{/if}
				</a>
			{/if}

			{#if message.reactions.length}
				<ul class="reactions" aria-label="Reactions">
					{#each message.reactions as r (reactionKey(r))}
						{@const mineR = app.me ? hasReacted(r, app.me.id) : false}
						{@const t = parseToken(r.emoji)}
						{@const names = r.tag ? app.reactorNames(message.id, r.tag, message.conversationId).join(', ') : ''}
						<li>
							<button
								class="react"
								class:mine={mineR}
								aria-pressed={mineR}
								aria-label="{emojiLabel(r.emoji)} {reactionCount(r)}, {mineR ? 'remove your reaction' : 'add your reaction'}"
								title={t ? [emojiLabel(r.emoji), names].filter(Boolean).join('\n') : names || undefined}
								onmouseenter={() => r.tag && app.loadReactors(message.conversationId, message.id, r.tag)}
								onfocus={() => r.tag && app.loadReactors(message.conversationId, message.id, r.tag)}
								onclick={() => react(r.emoji, r.tag)}
							>
								<span aria-hidden="true" class="face">
									{#if t}
										{@const source = app.emojiRef(message.conversationId, t.id, r.pictures, !r.tag)}
										{#if source}<ExprPicture {source} label=":{t.name}:" size={18} />{:else}:{t.name}:{/if}
									{:else}{r.emoji}{/if}
								</span>
								{reactionCount(r)}
							</button>
						</li>
					{/each}
				</ul>
			{/if}

			<DeviceNote {message} />

			{#if message.delivery === 'failed'}
				<p class="status error" role="alert">
					<Icon name="alert" size={14} /> Message not sent.
					<button class="linklike" onclick={() => app.retry(message.conversationId, message.nonce!)}>Retry</button>
					<button class="linklike" onclick={() => app.discardFailed(message.conversationId, message.nonce!)}>Discard</button>
				</p>
			{:else if message.delivery === 'unverified'}
				<p class="status warn" role="alert">
					<Icon name="alert" size={14} /> This message could not be verified and may not be from {app.nameAt(message.conversationId, message.authorId)}.
				</p>
			{/if}
		</div>
	</div>

	{#if actionable}
		<div class="toolbar" class:open={picker} role="toolbar" aria-label="Message actions">
			<!-- Pressed by the long press on the list (Timeline). -->
			<!-- svelte-ignore a11y_consider_explicit_label (hidden from everybody) -->
			<button hidden data-sheet onclick={openSheet}></button>
			{#each quick as e}
				{@const t = parseToken(e)}
				<button class="icon-btn emoji" aria-label="React with {emojiLabel(e)}" title="React with {emojiLabel(e)}" onclick={() => react(e)}>
					{#if t}<ExprPicture source={app.emojiRef(message.conversationId, t.id, undefined, true)} label=":{t.name}:" size={18} />{:else}{e}{/if}
				</button>
			{/each}
			<div class="pickwrap">
				<button class="icon-btn" data-picker-toggle aria-label="Add reaction" title="Add reaction" aria-expanded={picker} onclick={() => (picker = !picker)}>
					<Icon name="smile" size={16} />
				</button>
				{#if picker}
					<div class="picker" use:popPanel>
						<EmojiPicker conversationId={message.conversationId} label="Reaction" onpick={react} onclose={() => (picker = false)} />
					</div>
				{/if}
			</div>
			{#each actions as action (action.label)}
				<button class="icon-btn" aria-label={action.label} title={action.hint ?? action.label} data-edit={action.edit || undefined} aria-pressed={action.pressed} onclick={action.run}>
					<Icon name={action.icon} size={16} />
				</button>
			{/each}
		</div>
	{/if}
</div>

{#snippet face(emoji: string)}
	{@const t = parseToken(emoji)}
	{#if t}<ExprPicture source={app.emojiRef(message.conversationId, t.id, undefined, true)} label=":{t.name}:" size={24} />{:else}{emoji}{/if}
{/snippet}

{#if sheet}
	<MessageSheet bind:this={dialog} onclose={closeSheet}>
		{#if sheetPicker}
			<EmojiPicker conversationId={message.conversationId} label="Reaction" onpick={(e) => fromSheet(() => react(e))} onclose={() => (sheetPicker = false)} />
		{:else}
			<div class="sheet-quick">
				{#each quick as e}
					<button class="icon-btn" aria-label="React with {emojiLabel(e)}" onclick={() => fromSheet(() => react(e))}>{@render face(e)}</button>
				{/each}
				<button class="icon-btn" data-picker-toggle aria-label="Add reaction" onclick={() => (sheetPicker = true)}><Icon name="smile" /></button>
			</div>
			{#each sheetActions as action (action.label)}
				<button class="sheet-action" onclick={(e) => fromSheet(() => action.run(e))}>
					<Icon name={action.icon} />
					<span>{action.label}</span>
				</button>
			{/each}
		{/if}
	</MessageSheet>
{/if}

{#if viewing}
	<ImageViewer attachment={viewing} conversationId={message.conversationId} onclose={() => (viewing = null)} />
{/if}

<style>
	.reply-blocked {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.thumb {
		padding: 0;
		border: 0;
		background: none;
		cursor: zoom-in;
	}
	.frame {
		max-width: 100%;
		max-height: 18rem;
		overflow: hidden;
	}
	.frame .thumb {
		display: block;
		width: 100%;
		height: 100%;
	}
	.frame .thumb img {
		width: 100%;
		height: 100%;
		object-fit: scale-down;
		object-position: left;
	}
	.thumb img {
		display: block;
		max-width: min(24rem, 100%);
		max-height: 18rem;
		border-radius: var(--h-radius-md);
	}
	.err {
		color: var(--danger);
		font-size: 0.8rem;
	}
	.btn.small {
		padding: 0.1rem 0.5rem;
		font-size: 0.8rem;
	}
	.pinmark {
		font-size: 0.7rem;
		opacity: 0.7;
	}
	.msg {
		position: relative;
		padding: 0.1rem 1rem 0.1rem 1rem;
	}
	.msg:hover,
	.msg:focus-visible,
	.msg:has(:focus-visible) {
		background: var(--bg-hover);
	}
	.msg.pending {
		opacity: 0.6;
	}
	.msg:target {
		background: var(--mention-bg);
	}
	:global(.msg.flash) {
		animation: flash 1.6s ease-out;
	}
	@keyframes flash {
		from {
			background: var(--mention-bg);
		}
	}
	.body {
		display: flex;
		gap: 0.75rem;
	}
	.gutter-time {
		flex: none;
		width: 40px;
		padding-top: 0.25rem;
		font-size: 0.65rem;
		line-height: 1.2;
		white-space: nowrap;
		color: var(--text-faint);
		text-align: right;
		visibility: hidden;
	}
	.msg:hover .gutter-time,
	.msg:focus-visible .gutter-time,
	.msg:has(:focus-visible) .gutter-time {
		visibility: visible;
	}
	.content {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-width: 0;
		flex: 1;
	}
	.content > .head,
	.content > .text,
	.content > .edit {
		align-self: stretch;
	}
	.head {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}
	.hooked {
		font-size: 0.7rem;
		padding: 0 4px;
		border-radius: 3px;
		border: 1px solid currentColor;
		opacity: 0.7;
	}

	.author {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: 650;
		cursor: pointer;
	}
	time {
		font-size: 0.72rem;
		color: var(--text-faint);
	}
	.text {
		margin: 0;
		overflow-wrap: anywhere;
	}
	/* Markdown keeps the line breaks itself; here the template's whitespace would show as a
	   blank line under every message. Only the raw text of a problem notice needs it. */
	.text.problem {
		white-space: pre-wrap;
	}
	.edited {
		font-size: 0.7rem;
		color: var(--text-faint);
	}
	.reply-ref {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		/* Not wider than what is left of the column beside the picture's place. */
		max-width: calc(100% - 40px - 0.75rem);
		margin: 0.35rem 0 0.1rem calc(40px + 0.75rem);
		padding: 0;
		border: 0;
		background: none;
		color: var(--text-muted);
		font-size: 0.8rem;
		overflow: hidden;
		white-space: nowrap;
	}
	.reply-ref strong {
		flex: none;
	}
	.reply-ref span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.reply-ref:hover {
		color: var(--text);
	}
	.thread-link {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		margin: 0.25rem 0;
		padding: 0.15rem 0.5rem;
		border-radius: var(--h-radius-sm);
		font-size: 0.8rem;
		color: var(--text-muted);
		text-decoration: none;
	}
	.thread-link strong {
		color: var(--text);
	}
	.thread-link:hover {
		background: var(--bg-hover);
	}
	.thread-link .dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--danger);
	}
	.attachments,
	.reactions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0.3rem 0 0.1rem;
		padding: 0;
		list-style: none;
	}
	/* Never wider than the chat: a picture's frame shrinks with it. */
	.attachments,
	.attachments > li {
		max-width: 100%;
		min-width: 0;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		max-width: 100%;
		padding: 0.35rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		background: var(--bg-raised);
		font-size: 0.85rem;
	}
	.fname {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--accent);
	}
	.chip small {
		color: var(--text-faint);
	}
	.react {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.1rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-full);
		background: var(--bg-raised);
		font-size: 0.82rem;
	}
	.react.mine {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.status {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0.25rem 0 0;
		font-size: 0.82rem;
	}
	.status.error {
		color: var(--danger);
	}
	.status.warn {
		color: var(--warn);
	}
	.linklike {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		text-decoration: underline;
	}
	.edit {
		resize: vertical;
		min-height: 3rem;
		/* Scrolled into view above a phone's keyboard, its buttons come along. */
		scroll-margin-bottom: 4rem;
	}
	.edit-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.35rem;
	}
	.edit-actions .btn {
		padding: 0.2rem 0.7rem;
	}
	.hint {
		color: var(--text-faint);
	}
	/* What is pressed is no part of the text: copying messages leaves it out. */
	.toolbar,
	.reactions,
	.attachments .btn {
		-webkit-user-select: none;
		user-select: none;
	}
	/* A finger held on a message opens its actions, where the browser would select a word. */
	@media (pointer: coarse) {
		.msg {
			-webkit-user-select: none;
			user-select: none;
			-webkit-touch-callout: none;
		}
		.edit {
			-webkit-user-select: text;
			user-select: text;
		}
		/* No Escape key there: the buttons are big enough for a finger, the hint is of no use. */
		.edit-actions .btn {
			min-height: 2.75rem;
			padding: 0.5rem 1.1rem;
		}
		.edit-actions .hint {
			display: none;
		}
	}
	.toolbar {
		position: absolute;
		bottom: 100%;
		right: 1rem;
		/* In a narrow lane the buttons go on in a second row rather than out of sight. */
		max-width: calc(100% - 1.25rem);
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		opacity: 0;
		pointer-events: none;
		gap: 0.1rem;
		padding: 0.15rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		background: var(--bg-raised);
		box-shadow: var(--shadow);
		z-index: 2;
	}
	/* A phone: one row; the buttons give way when all of them do not fit at a finger's width. */
	@media (max-width: 760px) {
		.toolbar {
			flex-wrap: nowrap;
			gap: 0;
		}
		.toolbar > * {
			flex: 0 1 2.75rem;
			min-width: 0;
		}
		.pickwrap > .icon-btn {
			width: 100%;
		}
	}
	.msg:hover .toolbar,
	.msg:focus-visible .toolbar,
	.msg:has(:focus-visible) .toolbar,
	.msg .toolbar.open {
		opacity: 1;
		pointer-events: auto;
	}
	/* The last pointer on the list was a finger: a tap, which the browser also takes as pointing,
	   shows no buttons to be pressed by the same tap. */
	:global(.scroller[data-touch]) .msg .toolbar {
		opacity: 0;
		pointer-events: none;
	}
	.sheet-quick {
		display: flex;
		justify-content: space-around;
		margin-bottom: 0.25rem;
		font-size: 1.5rem;
	}
	.sheet-quick button {
		min-width: 44px;
		min-height: 44px;
	}
	.sheet-action {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		width: 100%;
		min-height: 48px;
		padding: 0 0.75rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
	}
	.sheet-action:active,
	.sheet-action:focus-visible {
		background: var(--bg-hover);
	}
	.pickwrap {
		position: relative;
	}
	.picker {
		position: absolute;
		right: 0;
		top: 2.3rem;
		z-index: 20;
	}
	.face {
		display: inline-flex;
		align-items: center;
	}
	.sticker {
		margin-top: 0.25rem;
	}
	.emoji {
		font-size: 1.1rem;
	}
	.problem {
		color: var(--text-muted);
		font-style: italic;
	}
</style>
