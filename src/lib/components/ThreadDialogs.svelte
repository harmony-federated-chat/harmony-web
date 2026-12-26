<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { channelPath } from '../logic/routes';
	import { useApp } from '../state/context';
	import { mayAttach } from '../logic/files';
	import Dialog from './Dialog.svelte';
	import { onMount } from 'svelte';
	import { unsentSource } from '../logic/unsent';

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

	// A forum post being written.
	onMount(() =>
		unsentSource(() => ({
			drafts: t.posting && (t.posting.title + t.posting.body).trim() ? 1 : 0,
			uploads: t.posting?.files.length ?? 0
		}))
	);

	async function start(e: SubmitEvent) {
		e.preventDefault();
		const made = await t.start();
		if (made) app.openThread(made);
	}

	/** Adds the picked files to the post, as the composer does. */
	function pick(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const p = t.posting;
		if (!p) return;
		for (const f of Array.from(input.files ?? [])) {
			const why = mayAttach(p.files.length, 0, f.size);
			if (why) p.error = why;
			else p.files.push(f);
		}
		input.value = '';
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

<Dialog pop bind:open={starting} title="Start a thread">
	{#if t.starting}
		<form onsubmit={start}>
			<p class="note">Replies go to the thread, not to the channel.</p>
			<!-- svelte-ignore a11y_autofocus -->
			<input class="input" autofocus bind:value={t.starting.name} placeholder="Thread name" aria-label="Thread name" maxlength="100" />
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
			<!-- svelte-ignore a11y_autofocus -->
			<input class="input" autofocus bind:value={t.posting.title} placeholder="Title" aria-label="Title" maxlength="100" />
			<textarea class="input" bind:value={t.posting.body} placeholder="First message" aria-label="First message" rows="5"></textarea>
			<input type="file" multiple aria-label="Attach files" onchange={pick} />
			{#each t.posting.files as f, i}
				<div class="file">
					{f.name}
					<button type="button" class="linklike" aria-label="Remove {f.name}" onclick={() => t.posting?.files.splice(i, 1)}>Remove</button>
				</div>
			{/each}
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
