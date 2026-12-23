<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// Another tab has the client. Nothing is loaded and nothing connects here.
	import { unsentText } from '../logic/unsent';
	import { useApp } from '../state/context';

	const app = useApp();
	let button = $state<HTMLButtonElement>();
	let cancel = $state<HTMLButtonElement>();
	const unsent = $derived(typeof app.take === 'string' ? undefined : app.take);
	const moving = $derived(app.take === 'moving');

	// The safe answer has the focus.
	$effect(() => (cancel ?? button)?.focus());
</script>

<main aria-labelledby="elsewhere-title">
	<section class="card">
		<h1 id="elsewhere-title">Harmony was opened somewhere else</h1>
		<p class="muted">It can run in one tab or window at a time. If this page comes back, close or reload the other tabs.</p>
		{#if unsent}
			<p role="alert">{unsentText(unsent)}</p>
			<div class="actions">
				<button class="btn" bind:this={cancel} onclick={() => app.backend.cancelUse()}>Cancel</button>
				<button class="btn primary" onclick={() => app.backend.useHere(true)}>Use it here anyway</button>
			</div>
		{:else}
			<div>
				<button class="btn primary" bind:this={button} disabled={moving} onclick={() => app.backend.useHere()}>
					{moving ? 'Moving Harmony here…' : 'Use it here'}
				</button>
			</div>
		{/if}
	</section>
</main>

<style>
	main {
		position: fixed;
		inset: 0;
		z-index: 90;
		display: grid;
		place-items: center;
		padding: 16px;
		overflow: auto;
		background: var(--bg-main);
		color: var(--text);
	}
	.card {
		display: grid;
		gap: 0.75rem;
		width: min(28rem, 100%);
		padding: 1.5rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-lg);
		background: var(--bg-raised);
	}
	h1 {
		margin: 0;
		font-size: 1.4rem;
	}
	p {
		margin: 0;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
</style>
