<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { safeNext } from '../../../lib/logic/invite';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { CALLBACK_MESSAGE } from '../../../lib/backend/browser';
	import { useApp } from '../../../lib/state/context';

	// Where the identity provider sends the browser back: after signing in (a full-page
	// redirect), or after confirming a sensitive action in a popup, which hands the URL to the
	// page that opened it.
	const app = useApp();
	let failed = $state('');
	/** "Try again" keeps the way back, an invitation for one. */
	let again = $state('/login');

	onMount(() => {
		const opener = window.opener as Window | null;
		if (opener && opener !== window) {
			opener.postMessage({ type: CALLBACK_MESSAGE, url: location.href }, location.origin);
			window.close();
			return;
		}
		app
			.completeLogin(location.href)
			.then((back) => goto(safeNext(back ?? null), { replaceState: true }))
			.catch((e) => {
				const back = app.backend.pendingReturn();
				if (back) again = `/login?next=${encodeURIComponent(back)}`;
				failed = e instanceof Error ? e.message : String(e);
			});
	});
</script>

<svelte:head><title>Signing in · Harmony</title></svelte:head>

<main>
	{#if failed}
		<div class="card">
			<h1>Sign-in failed</h1>
			<p role="alert">{failed}</p>
			<a class="btn primary" href={again} data-sveltekit-reload>Try again</a>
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
