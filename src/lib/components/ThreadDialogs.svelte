<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { channelPath } from '../logic/routes';
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	/** The dialogs of threads (desktop `view/dialog/thread.rs`, `Confirm::DeleteThread`): name a
	 * thread, write a forum post, confirm deleting a thread. */
	const app = useApp();
	const t = app.threads;
	let starting = $state(false);
	let posting = $state(false);
	let deleting = $state(false);
	$effect(() => {
		starting = t.starting !== null;
		posting = t.posting !== null;
		deleting = t.deleting !== null;
	});
	$effect(() => {
		if (!starting && t.starting) t.starting = null;
		if (!posting && t.posting) t.posting = null;
		if (!deleting && t.deleting) t.deleting = null;
	});

	async function start(e: SubmitEvent) {
		e.preventDefault();
		const made = await t.start();
		if (made) app.openThread(made);
	}

	async function post(e: SubmitEvent) {
		e.preventDefault();
		const made = await t.post();
		if (made) app.openThread(made);
	}

	async function remove() {
		const channel = await t.confirmDelete();
		const m = app.lanes.main;
		if (channel && m?.community && app.lanes.thread) app.lanes.navigate(channelPath(m.community, channel), true);
	}
</script>

<Dialog bind:open={starting} title="Start a thread">
	{#if t.starting}
		<form onsubmit={start}>
			<p class="note">Replies go to the thread, not to the channel.</p>
			<input class="input" bind:value={t.starting.name} placeholder="Thread name" aria-label="Thread name" maxlength="100" />
			{#if t.starting.error}<p class="error" role="alert">{t.starting.error}</p>{/if}
			<div class="actions">
				<button type="button" class="btn" onclick={() => (starting = false)}>Cancel</button>
				<button class="btn primary" disabled={t.starting.busy}>Start</button>
			</div>
		</form>
	{/if}
</Dialog>

<Dialog bind:open={posting} title="New post">
	{#if t.posting}
		<form onsubmit={post}>
			<input class="input" bind:value={t.posting.title} placeholder="Title" aria-label="Title" maxlength="100" />
			<textarea class="input" bind:value={t.posting.body} placeholder="First message" aria-label="First message" rows="5"></textarea>
			{#if t.posting.error}<p class="error" role="alert">{t.posting.error}</p>{/if}
			<div class="actions">
				<button type="button" class="btn" onclick={() => (posting = false)}>Cancel</button>
				<button class="btn primary" disabled={t.posting.busy}>Post</button>
			</div>
		</form>
	{/if}
</Dialog>

<Dialog bind:open={deleting} title="Delete this thread?">
	<p>The thread and all its messages are deleted for everyone. This can't be undone.</p>
	<div class="actions">
		<button class="btn" onclick={() => (deleting = false)}>Cancel</button>
		<button class="btn danger" onclick={remove}>Delete thread</button>
	</div>
</Dialog>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.input {
		width: 100%;
		box-sizing: border-box;
	}
	.note {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: 0.85rem;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
