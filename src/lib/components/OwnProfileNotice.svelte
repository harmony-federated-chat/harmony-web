<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// The own profile has values to ask about (harmony-chat §2.11.7): above the main view and in
	// the settings (`stays`) until answered.
	import { useApp } from '../state/context';

	let { stays = false }: { stays?: boolean } = $props();
	const app = useApp();
</script>

{#if app.own.profile?.toConfirm}
	<div class="notice" class:stays role="region" aria-label="Your profile">
		<span>Is this still your profile?</span>
		<button class="btn primary" onclick={() => (app.own.asking = true)}>Check</button>
	</div>
{/if}

<style>
	.notice {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--border);
		background: var(--accent-soft);
	}
	.stays {
		margin-bottom: 1rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
	}
</style>
