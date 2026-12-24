<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// The device that was signed out: plain at once, with who did it as soon as that is known.
	// The chat client is left open, or the statement would not arrive.
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { signedOutText } from '../logic/newway';
	import { useApp } from '../state/context';

	const app = useApp();
	const by = $derived(app.devices.signedOut);

	onMount(() => void app.devices.askSignedOut());
</script>

<main aria-labelledby="signed-out-title">
	<section class="card">
		<h1 id="signed-out-title">You are signed out</h1>
		{#if by}
			<p role="alert">{signedOutText(by)}</p>
			<p class="muted">To start fresh, sign in again and choose Start fresh.</p>
		{:else}
			<p role="alert">{app.sessionEnded}</p>
		{/if}
		<p class="muted">
			Signing in again sets this browser up as a new device. To keep reading older messages, then approve it from
			another of your signed-in devices or enter your recovery code. Without either they cannot be read here any more.
		</p>
		{#if app.unsent().length > 0}
			<p class="muted">Messages that were not sent are lost when you sign in again.</p>
			<div><button class="btn" onclick={() => app.copyUnsent()}>Copy unsent messages</button></div>
		{/if}
		<div><button class="btn primary" onclick={() => app.login(page.url.pathname + page.url.search)}>Sign in again</button></div>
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
