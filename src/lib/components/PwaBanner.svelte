<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';

	const app = useApp();
	const offline = $derived(!app.pwa.online || app.connected === false);
	// A phone that wakes the app has lost the connection for a second or two: said only when it
	// takes longer while somebody looks.
	const PATIENCE_MS = 4000;
	let visible = $state(document.visibilityState === 'visible');
	let told = $state(false);
	$effect(() => {
		if (!offline || !visible) {
			told = false;
			return;
		}
		const timer = setTimeout(() => (told = true), PATIENCE_MS);
		return () => clearTimeout(timer);
	});
</script>

<svelte:document onvisibilitychange={() => (visible = document.visibilityState === 'visible')} />

{#if told}
	<div class="banner" role="status">You are offline. Harmony reconnects when the network is back.</div>
{/if}
{#if app.pwa.updateReady}
	<div class="banner update" role="status">
		<span>New version available.</span>
		<button disabled={app.pwa.updating} onclick={() => app.pwa.applyUpdate(() => location.reload())}>{app.pwa.updating ? 'Reloading…' : 'Reload'}</button>
	</div>
{/if}

<style>
	.banner {
		position: fixed;
		top: env(safe-area-inset-top, 0);
		left: 50%;
		transform: translateX(-50%);
		z-index: 110;
		display: flex;
		align-items: center;
		gap: 12px;
		max-width: min(560px, calc(100vw - 16px));
		padding: 6px 14px;
		border-radius: 0 0 8px 8px;
		background: var(--bg-raised, var(--bg-sidebar));
		color: var(--text);
		box-shadow: var(--shadow);
		font-size: 0.9em;
	}
	.update {
		top: auto;
		bottom: calc(env(safe-area-inset-bottom, 0) + 72px);
		border-radius: var(--h-radius-md);
	}
	button {
		padding: 4px 10px;
		border-radius: var(--h-radius-sm);
		cursor: pointer;
		min-height: 32px;
	}
</style>
