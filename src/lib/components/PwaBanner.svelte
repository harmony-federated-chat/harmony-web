<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';

	const app = useApp();
	const offline = $derived(!app.pwa.online || app.connected === false);
</script>

{#if offline}
	<div class="banner" role="status">You are offline. Harmony reconnects when the network is back.</div>
{/if}
{#if app.pwa.updateReady}
	<div class="banner update" role="status">
		<span>New version available.</span>
		<button onclick={() => app.pwa.applyUpdate(() => location.reload())}>Reload</button>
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
