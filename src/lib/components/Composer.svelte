<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import { formatBytes } from '../logic/text';
	import Icon from './Icon.svelte';

	let { conversationId, placeholder }: { conversationId: string; placeholder: string } = $props();
	const app = useApp();

	// Unsent text survives switching conversations.
	const drafts = new Map<string, string>();

	let text = $state('');
	let files = $state<File[]>([]);
	let area: HTMLTextAreaElement | undefined = $state();
	let fileInput: HTMLInputElement | undefined = $state();

	const replyId = $derived(app.replyTo[conversationId]);
	const replyMsg = $derived(app.conversation(conversationId).messages.find((m) => m.id === replyId));
	const typing = $derived(app.typingNames(conversationId));

	// svelte-ignore state_referenced_locally
	let current = conversationId;
	$effect(() => {
		// Switch drafts when the conversation changes.
		const id = conversationId;
		if (id !== current) {
			drafts.set(current, text);
			current = id;
			text = drafts.get(id) ?? '';
			files = [];
		}
	});

	$effect(() => {
		void text;
		if (!area) return;
		area.style.height = 'auto';
		area.style.height = Math.min(area.scrollHeight, 200) + 'px';
	});

	export function focus() {
		area?.focus();
	}

	function submit() {
		if (!text.trim() && files.length === 0) return;
		const body = text;
		const attached = files;
		text = '';
		files = [];
		drafts.delete(conversationId);
		void app.send(conversationId, body, attached);
		area?.focus();
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
			e.preventDefault();
			submit();
		} else if (e.key === 'Escape' && replyId) {
			app.setReply(conversationId, undefined);
		}
	}

	function oninput() {
		if (text.trim()) app.notifyTyping(conversationId);
	}

	function pick(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		files = [...files, ...Array.from(input.files ?? [])];
		input.value = '';
	}
</script>

<div class="composer">
	{#if replyId}
		<div class="reply">
			<Icon name="reply" size={14} />
			<span>
				Replying to <strong>{replyMsg ? app.userName(replyMsg.authorId) : 'a message'}</strong>
				{#if replyMsg}<em>{replyMsg.content || 'Attachment'}</em>{/if}
			</span>
			<button class="icon-btn" aria-label="Cancel reply" onclick={() => app.setReply(conversationId, undefined)}>
				<Icon name="x" size={14} />
			</button>
		</div>
	{/if}
	{#if files.length}
		<ul class="files" aria-label="Attachments to send">
			{#each files as f, i}
				<li class="chip">
					<Icon name="file" size={14} />
					<span>{f.name}</span>
					<small>{formatBytes(f.size)}</small>
					<button class="icon-btn" aria-label="Remove {f.name}" onclick={() => (files = files.filter((_, j) => j !== i))}>
						<Icon name="x" size={12} />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
	<div class="row">
		<input bind:this={fileInput} type="file" multiple hidden onchange={pick} />
		<button class="icon-btn" aria-label="Attach a file" onclick={() => fileInput?.click()}>
			<Icon name="clip" />
		</button>
		<textarea
			bind:this={area}
			bind:value={text}
			{onkeydown}
			{oninput}
			rows="1"
			{placeholder}
			aria-label={placeholder}
			maxlength="4000"
		></textarea>
		<button class="icon-btn send" aria-label="Send message" disabled={!text.trim() && !files.length} onclick={submit}>
			<Icon name="send" />
		</button>
	</div>
	<div class="typing" aria-live="polite">{typing}&nbsp;</div>
</div>

<style>
	.composer {
		flex: none;
		padding: 0 1rem 0.25rem;
	}
	.row {
		display: flex;
		align-items: flex-end;
		gap: 0.25rem;
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--bg-raised);
	}
	.row:focus-within {
		border-color: var(--accent);
	}
	textarea {
		flex: 1;
		min-height: 1.6rem;
		max-height: 200px;
		padding: 0.25rem 0.3rem;
		border: 0;
		outline: 0;
		background: none;
		resize: none;
		line-height: 1.4;
	}
	.send:not(:disabled) {
		color: var(--accent);
	}
	.send:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.reply {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: -4px;
		padding: 0.4rem 0.75rem 0.6rem;
		border-radius: 10px 10px 0 0;
		background: var(--bg-hover);
		color: var(--text-muted);
		font-size: 0.82rem;
	}
	.reply span {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.reply em {
		margin-left: 0.4rem;
		color: var(--text-faint);
	}
	.files {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0 0 0.4rem;
		padding: 0;
		list-style: none;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.1rem 0.3rem 0.1rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg-raised);
		font-size: 0.82rem;
	}
	.chip small {
		color: var(--text-faint);
	}
	.typing {
		height: 1.3rem;
		padding: 0.15rem 0.5rem 0;
		color: var(--text-muted);
		font-size: 0.78rem;
	}
</style>
