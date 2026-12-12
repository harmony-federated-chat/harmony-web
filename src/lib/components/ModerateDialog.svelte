<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Moderate screen (desktop `view_moderation.rs`): a tab per permission. Built so far: Roles. -->
<script lang="ts">
	import { useApp } from '../state/context';
	import { AVAILABLE_TABS, TAB_LABELS, modTabs } from '../logic/moderation';
	import Dialog from './Dialog.svelte';
	import RolesTab from './RolesTab.svelte';

	const app = useApp();
	const m = app.manage;
	const mod = $derived(m.moderate);
	const tabs = $derived(mod ? modTabs(app.permsOf(mod.community), AVAILABLE_TABS) : []);
	const name = $derived(app.communities.find((c) => c.id === mod?.community)?.name ?? '');
</script>

<Dialog wide bind:open={() => !!m.moderate, (v) => { if (!v) m.closeModerate(); }} title="Moderation">
	{#if mod}
		<div class="layout">
			<nav aria-label="Moderation">
				<small class="muted">{name}</small>
				{#each tabs as t (t)}
					<button class:on={mod.tab === t} aria-current={mod.tab === t ? 'page' : undefined} onclick={() => m.showTab(t)}>{TAB_LABELS[t]}</button>
				{/each}
			</nav>
			<section>
				{#if mod.notice}<p class="notice" role="status">{mod.notice}</p>{/if}
				{#if mod.tab === 'roles'}
					{#if mod.roles}<RolesTab tab={mod.roles} />{:else if !mod.notice}<p class="muted">Loading the roles...</p>{/if}
				{/if}
			</section>
		</div>
	{/if}
</Dialog>

<style>
	.layout {
		display: flex;
		gap: 1.5rem;
		min-height: 24rem;
	}
	nav {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		width: 11rem;
		flex: none;
	}
	nav button {
		padding: 0.45rem 0.7rem;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--text);
		text-align: left;
	}
	nav button:hover,
	nav button.on {
		background: var(--bg-hover);
	}
	section {
		flex: 1;
		min-width: 0;
		max-height: 70vh;
		overflow-y: auto;
	}
	.muted {
		color: var(--text-muted);
	}
	.notice {
		color: var(--danger);
	}
</style>
