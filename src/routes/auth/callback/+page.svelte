<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { safeNext } from '../../../lib/logic/invite';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { handOver } from '../../../lib/logic/confirm';
	import { useApp } from '../../../lib/state/context';

	// Where the identity provider sends the browser back: after signing in (a full-page
	// redirect), or after confirming a sensitive action, whose URL goes to the page that asked.
	// On a phone that page may be gone, or not the one that opened this window.
	const app = useApp();
	let failed = $state('');
	/** A confirmation: `again` if the action must be chosen once more. */
	let confirmed = $state<'' | 'done' | 'again'>('');
	/** "Try again" keeps the way back, an invitation for one. */
	let again = $state('/login');

	async function confirm(opener: Window | null) {
		const taken = await handOver(location.href, opener, location.origin);
		try {
			if (!taken) await app.boot();
			confirmed = !taken && app.backend.keepConfirmation(location.href) ? 'again' : 'done';
		} catch {
			// Refused or cancelled, and nobody waits for the answer.
			confirmed = 'done';
		}
		// The address holds the proof.
		history.replaceState(history.state, '', location.pathname);
		if (confirmed === 'done') window.close();
	}

	async function comeBack() {
		const opener = window.opener === window ? null : (window.opener as Window | null);
		// A window that was opened has nobody else to ask, and need not load the client.
		if (opener) return confirm(opener);
		try {
			await app.boot();
			if (app.backend.isConfirmation(location.href)) return confirm(null);
			const back = await app.completeLogin(location.href);
			await goto(safeNext(back ?? null), { replaceState: true });
		} catch (e) {
			const back = app.backend?.pendingReturn();
			if (back) again = `/login?next=${encodeURIComponent(back)}`;
			failed = e instanceof Error ? e.message : String(e);
		}
	}

	onMount(() => void comeBack());
</script>

<svelte:head><title>Signing in · Harmony</title></svelte:head>

<main>
	{#if failed}
		<div class="card">
			<h1>Sign-in failed</h1>
			<p role="alert">{failed}</p>
			<a class="btn primary" href={again} data-sveltekit-reload>Try again</a>
		</div>
	{:else if confirmed}
		<div class="card">
			<h1>{confirmed === 'again' ? 'Almost done' : 'Back to Harmony'}</h1>
			{#if confirmed === 'again'}<p role="status">Press the same button once more to finish.</p>{/if}
			<a class="btn primary" href="/" data-sveltekit-reload>Open Harmony</a>
		</div>
	{:else}
		<p role="status">Signing in… Harmony closes in your other tabs.</p>
	{/if}
</main>

<style>
	main {
		display: grid;
		place-items: center;
		height: 100dvh;
		color: var(--text-muted);
	}
	.card {
		display: grid;
		gap: 12px;
		max-width: 420px;
		padding: 28px;
		border-radius: var(--h-radius-lg);
		background: var(--bg-sidebar);
		text-align: center;
	}
	h1 {
		margin: 0;
		color: var(--text);
		font-size: 1.4rem;
	}
</style>
