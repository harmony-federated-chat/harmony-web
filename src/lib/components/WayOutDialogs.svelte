<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// The questions before leaving a community and before blocking someone.
	import { blockWords, leaveWords } from '../logic/wayout';
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	const app = useApp();

	const community = $derived(app.leaveAsk ? app.community(app.leaveAsk) : undefined);
	const leave = $derived(community ? leaveWords(community.name, community.ownerId === app.me?.id) : null);
	const name = $derived(app.blockName());
	const block = $derived(name ? blockWords(name) : null);
</script>

<Dialog bind:open={() => !!leave, (v) => { if (!v) app.leaveAsk = null; }} title={leave?.title ?? 'Leave'}>
	{#if leave && community}
		<p class="muted">{leave.body}</p>
		<div class="actions">
			<button class="btn" onclick={() => (app.leaveAsk = null)}>{leave.button ? 'Cancel' : 'Close'}</button>
			{#if leave.button}
				<button class="btn danger" onclick={() => app.leaveCommunity(community.id)}>{leave.button}</button>
			{/if}
		</div>
	{/if}
</Dialog>

<Dialog bind:open={() => !!block, (v) => { if (!v) app.blockAsk = null; }} title={block?.title ?? 'Block'}>
	{#if block && app.blockAsk}
		<p class="muted">{block.body}</p>
		<div class="actions">
			<button class="btn" onclick={() => (app.blockAsk = null)}>Cancel</button>
			<button class="btn danger" onclick={() => app.blockAsk && app.block(app.blockAsk)}>{block.button}</button>
		</div>
	{/if}
</Dialog>

<style>
	p {
		margin: 0 0 0.75rem;
	}
	.muted {
		color: var(--text-muted);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
