<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let {
		open = $bindable(false),
		title,
		wide = false,
		locked = false,
		children
	}: { open: boolean; title: string; wide?: boolean; locked?: boolean; children: Snippet } = $props();

	let el: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (!el) return;
		if (open && !el.open) el.showModal();
		if (!open && el.open) el.close();
	});
</script>

<!-- A locked dialog (something shown only once) is not closed by Escape; the browser lets a
     second Escape through, so it is opened again. -->
<dialog
	bind:this={el}
	class:wide
	oncancel={(e) => locked && e.preventDefault()}
	onclose={() => (locked && open ? el?.showModal() : (open = false))}
	aria-label={title}
>
	{#if open}
		<header>
			<h2>{title}</h2>
			{#if !locked}
				<button class="icon-btn" aria-label="Close" onclick={() => (open = false)}><Icon name="x" /></button>
			{/if}
		</header>
		<div class="body">{@render children()}</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(26rem, calc(100vw - 2rem));
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--bg-raised);
		color: var(--text);
		box-shadow: var(--shadow);
	}
	dialog.wide {
		width: min(60rem, calc(100vw - 2rem));
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 1rem 1.25rem 0;
	}
	h2 {
		margin: 0;
		font-size: 1.15rem;
	}
	.body {
		padding: 1rem 1.25rem 1.25rem;
	}
</style>
