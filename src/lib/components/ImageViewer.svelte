<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { Attachment } from '../backend/types';
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';

	/** The picture full size, with Save (desktop `view/dialog/viewer.rs`). */
	let { attachment, conversationId, onclose }: { attachment: Attachment; conversationId: string; onclose: () => void } = $props();
	const app = useApp();
	const preview = $derived(app.preview(attachment.id));
	const save = $derived(app.saveState(attachment.id));
	let el: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (el && !el.open) el.showModal();
		if (!preview) app.showImage(conversationId, attachment);
	});
</script>

<dialog bind:this={el} onclose={onclose} aria-label={attachment.name}>
	<header>
		<h2>{attachment.name}</h2>
		<button class="icon-btn" aria-label="Close" onclick={onclose}><Icon name="x" /></button>
	</header>
	<div class="picture">
		{#if preview?.kind === 'ready'}
			<img src={preview.url} alt={attachment.name} />
		{:else if preview?.kind === 'failed'}
			<p class="err">Could not load the picture: {preview.error}</p>
		{:else}
			<p>Loading...</p>
		{/if}
	</div>
	<footer>
		{#if save?.kind === 'saving'}
			<small>Downloading...</small>
		{:else}
			<button class="btn" onclick={() => app.saveFile(conversationId, attachment)}>Save</button>
			{#if save?.kind === 'saved'}<small>Saved</small>{/if}
			{#if save?.kind === 'failed'}<span class="err">{save.error}</span>{/if}
		{/if}
		<button class="btn" onclick={onclose}>Close</button>
	</footer>
</dialog>

<style>
	dialog {
		max-width: min(60rem, calc(100vw - 2rem));
		max-height: calc(100vh - 2rem);
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--bg-raised);
		color: var(--text);
		padding: 0.75rem;
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	header,
	footer {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	h2 {
		flex: 1;
		margin: 0;
		font-size: 1rem;
	}
	.picture img {
		display: block;
		max-width: 100%;
		max-height: 70vh;
		margin: 0.5rem auto;
	}
	.err {
		color: var(--danger);
	}
</style>
