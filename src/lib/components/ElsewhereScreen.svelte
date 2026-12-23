<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// Another tab has the client. Nothing is loaded and nothing connects here.
	import { onMount } from 'svelte';
	import { useApp } from '../state/context';

	const app = useApp();
	let button: HTMLButtonElement;

	onMount(() => button.focus());
</script>

<main aria-labelledby="elsewhere-title">
	<section class="card">
		<h1 id="elsewhere-title">Harmony is open in another tab</h1>
		<p class="muted">It can run in one tab or window at a time.</p>
		<div><button class="btn primary" bind:this={button} onclick={() => app.backend.useHere()}>Use it here</button></div>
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
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
</style>
