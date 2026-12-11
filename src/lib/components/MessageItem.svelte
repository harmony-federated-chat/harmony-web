<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { Message } from '../backend/types';
	import { useApp } from '../state/context';
	import { hasReacted } from '../logic/reactions';
	import { formatBytes, tokenize } from '../logic/text';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';

	let {
		message,
		compact,
		replied,
		onjump
	}: {
		message: Message;
		/** Continuation of a group: no avatar or name. */
		compact: boolean;
		replied?: Message;
		onjump: (id: string) => void;
	} = $props();

	const app = useApp();
	const QUICK = ['👍', '❤️', '😄', '🎉', '👀', '🚀'];
	const mine = $derived(message.authorId === app.me?.id);
	const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	const full = (ts: number) => new Date(ts).toLocaleString();

	let picker = $state(false);
	let tools = $state(false);
	let editing = $state(false);
	let draft = $state('');

	function startEdit() {
		draft = message.content;
		editing = true;
		picker = false;
	}

	async function saveEdit() {
		const text = draft.trim();
		editing = false;
		if (text && text !== message.content) await app.edit(message.conversationId, message.id, text);
	}

	function editKey(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
			e.preventDefault();
			void saveEdit();
		} else if (e.key === 'Escape') {
			editing = false;
		}
	}

	function react(emoji: string) {
		picker = false;
		void app.react(message.conversationId, message.id, emoji);
	}

	const pending = $derived(message.delivery === 'pending');
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div
	class="msg"
	class:compact
	class:pending
	class:tools
	onclick={() => (tools = !tools)}
	id="msg-{message.id}"
	role="article"
	aria-label="Message from {app.userName(message.authorId)}"
>
	{#if message.replyTo}
		<button class="reply-ref" onclick={() => onjump(message.replyTo!)}>
			<Icon name="reply" size={12} />
			{#if replied}
				<strong>{app.userName(replied.authorId)}</strong>
				<span>{replied.content || 'Attachment'}</span>
			{:else}
				<span>Original message not loaded</span>
			{/if}
		</button>
	{/if}

	<div class="body">
		{#if !compact}
			<Avatar id={message.authorId} name={app.userName(message.authorId)} size={40} />
		{:else}
			<time class="gutter-time" datetime={new Date(message.createdAt).toISOString()} title={full(message.createdAt)}>
				{time(message.createdAt)}
			</time>
		{/if}
		<div class="content">
			{#if !compact}
				<div class="head">
					<strong class="author">{app.userName(message.authorId)}</strong>
					<time datetime={new Date(message.createdAt).toISOString()} title={full(message.createdAt)}>
						{time(message.createdAt)}
					</time>
				</div>
			{/if}

			{#if editing}
				<!-- svelte-ignore a11y_autofocus -->
				<textarea class="input edit" bind:value={draft} onkeydown={editKey} rows="2" aria-label="Edit message" autofocus></textarea>
				<small class="hint">Enter to save, Escape to cancel</small>
			{:else if message.delivery === 'problem'}
				<!-- Not readable (yet), or rejected: the desktop's `Delivery::Problem`. -->
				<p class="text problem" title={message.problem}>{message.content}</p>
			{:else if message.content}
				<p class="text">
					{#each tokenize(message.content) as t}
						{#if t.kind === 'mention'}<span class="mention">{t.text}</span>
						{:else if t.kind === 'channel'}<span class="chanref">{t.text}</span>
						{:else}{t.text}{/if}
					{/each}
					{#if message.editedAt}<span class="edited" title={full(message.editedAt)}>(edited)</span>{/if}
				</p>
			{/if}

			{#if message.attachments.length}
				<ul class="attachments">
					{#each message.attachments as a (a.id)}
						<li class="chip">
							<Icon name="file" size={16} />
							<span class="fname">{a.name}</span>
							<small>{formatBytes(a.size)}</small>
						</li>
					{/each}
				</ul>
			{/if}

			{#if message.reactions.length}
				<ul class="reactions" aria-label="Reactions">
					{#each message.reactions as r (r.emoji)}
						{@const mineR = app.me ? hasReacted(r, app.me.id) : false}
						<li>
							<button
								class="react"
								class:mine={mineR}
								aria-pressed={mineR}
								aria-label="{r.emoji} {r.userIds.length}, {mineR ? 'remove your reaction' : 'add your reaction'}"
								onclick={() => react(r.emoji)}
							>
								<span aria-hidden="true">{r.emoji}</span>
								{r.userIds.length}
							</button>
						</li>
					{/each}
				</ul>
			{/if}

			{#if message.delivery === 'failed'}
				<p class="status error" role="alert">
					<Icon name="alert" size={14} /> Message not sent.
					<button class="linklike" onclick={() => app.retry(message.conversationId, message.nonce!)}>Retry</button>
					<button class="linklike" onclick={() => app.discardFailed(message.conversationId, message.nonce!)}>Discard</button>
				</p>
			{:else if message.delivery === 'unverified'}
				<p class="status warn" role="alert">
					<Icon name="alert" size={14} /> This message could not be verified and may not be from {app.userName(message.authorId)}.
				</p>
			{/if}
		</div>
	</div>

	{#if !pending && message.delivery !== 'failed' && message.delivery !== 'problem' && !editing}
		<div class="toolbar" role="toolbar" aria-label="Message actions">
			<div class="pickwrap">
				<button class="icon-btn" aria-label="Add reaction" aria-expanded={picker} onclick={() => (picker = !picker)}>
					<Icon name="smile" size={16} />
				</button>
				{#if picker}
					<div class="picker" role="menu" tabindex="-1" onkeydown={(e) => e.key === 'Escape' && (picker = false)}>
						{#each QUICK as e}
							<button role="menuitem" class="icon-btn emoji" aria-label="React with {e}" onclick={() => react(e)}>{e}</button>
						{/each}
					</div>
				{/if}
			</div>
			<button class="icon-btn" aria-label="Reply" onclick={() => app.setReply(message.conversationId, message.id)}>
				<Icon name="reply" size={16} />
			</button>
			{#if mine}
				<button class="icon-btn" aria-label="Edit message" onclick={startEdit}><Icon name="edit" size={16} /></button>
				<button class="icon-btn" aria-label="Delete message" onclick={() => app.remove(message.conversationId, message.id)}>
					<Icon name="trash" size={16} />
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.msg {
		position: relative;
		padding: 0.1rem 1rem 0.1rem 1rem;
	}
	.msg:hover,
	.msg:focus-within {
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
	.msg:focus-within .gutter-time {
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
	.author {
		font-weight: 650;
	}
	time {
		font-size: 0.72rem;
		color: var(--text-faint);
	}
	.text {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.mention {
		padding: 0 2px;
		border-radius: 4px;
		background: var(--mention-bg);
		color: var(--warn);
		font-weight: 600;
	}
	.chanref {
		color: var(--accent);
		font-weight: 500;
	}
	.edited {
		font-size: 0.7rem;
		color: var(--text-faint);
	}
	.reply-ref {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		max-width: 100%;
		margin: 0.35rem 0 0.1rem calc(40px + 0.75rem);
		padding: 0;
		border: 0;
		background: none;
		color: var(--text-muted);
		font-size: 0.8rem;
		overflow: hidden;
		white-space: nowrap;
	}
	.reply-ref span {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.reply-ref:hover {
		color: var(--text);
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
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		max-width: 100%;
		padding: 0.35rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: 8px;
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
		border-radius: 999px;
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
	}
	.hint {
		color: var(--text-faint);
	}
	.toolbar {
		position: absolute;
		top: -14px;
		right: 1rem;
		display: flex;
		opacity: 0;
		pointer-events: none;
		gap: 0.1rem;
		padding: 0.15rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg-raised);
		box-shadow: var(--shadow);
		z-index: 2;
	}
	.msg:hover .toolbar,
	.msg:focus-within .toolbar {
		opacity: 1;
		pointer-events: auto;
	}
	@media (hover: none) {
		.msg.tools .toolbar {
			opacity: 1;
			pointer-events: auto;
		}
	}
	.pickwrap {
		position: relative;
	}
	.picker {
		position: absolute;
		right: 0;
		top: 2.3rem;
		display: flex;
		gap: 0.1rem;
		padding: 0.25rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg-raised);
		box-shadow: var(--shadow);
	}
	.emoji {
		font-size: 1.1rem;
	}
	.problem {
		color: var(--text-muted);
		font-style: italic;
	}
</style>
