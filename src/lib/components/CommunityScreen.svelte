<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- Community settings and moderation (desktop `view_moderation.rs`): one window with tabs, a
	tab per permission (`logic/moderation.ts` says which screen has which). -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { useApp } from '../state/context';
	import { TAB_LABELS, modTabs, settingsTabs } from '../logic/moderation';
	import Dialog from './Dialog.svelte';
	import CommunityOverview from './CommunityOverview.svelte';
	import RolesTab from './RolesTab.svelte';
	import ExpressionsTab from './ExpressionsTab.svelte';
	import ModReports from './ModReports.svelte';
	import ModAudit from './ModAudit.svelte';
	import ModRules from './ModRules.svelte';
	import ModSlow from './ModSlow.svelte';
	import ModHooks from './ModHooks.svelte';
	import ModServers from './ModServers.svelte';

	const app = useApp();
	const m = app.manage;
	const mod = $derived(m.moderate);
	const tabs = $derived(mod ? (mod.screen === 'settings' ? settingsTabs : modTabs)(app.permsOf(mod.community)) : []);
	const title = $derived(mod?.screen === 'settings' ? 'Community settings' : 'Moderation');
	const name = $derived(app.communities.find((c) => c.id === mod?.community)?.name ?? '');

	// The tabs follow the permissions live, and so does the open one.
	$effect(() => {
		void [tabs, app.communities];
		untrack(() => void m.keepTab());
	});
</script>

<Dialog wide bind:open={() => !!m.moderate, (v) => { if (!v) m.closeModerate(); }} {title}>
	{#if mod}
		<div class="layout">
			<nav aria-label={title}>
				<small class="muted">{name}</small>
				{#each tabs as t (t)}
					<button class:on={mod.tab === t} aria-current={mod.tab === t ? 'page' : undefined} onclick={() => m.showTab(t)}>{TAB_LABELS[t]}</button>
				{/each}
			</nav>
			<section>
				{#if mod.notice}<p class="notice" role="status">{mod.notice}</p>{/if}
				{#if mod.tab === 'overview'}
					<CommunityOverview />
				{:else if mod.tab === 'roles'}
					{#if mod.roles}<RolesTab tab={mod.roles} />{:else if !mod.notice}<p class="muted">Loading the roles...</p>{/if}
				{:else if mod.tab === 'reports'}
					{#if mod.reports}<ModReports tab={mod.reports} community={mod.community} />{/if}
				{:else if mod.tab === 'audit'}
					{#if mod.audit}<ModAudit tab={mod.audit} community={mod.community} />{/if}
				{:else if mod.tab === 'rules'}
					{#if mod.rules}<ModRules tab={mod.rules} />{:else if !mod.notice}<p class="muted">Loading the rules...</p>{/if}
				{:else if mod.tab === 'channels'}
					{#if mod.slow}<ModSlow tab={mod.slow} community={mod.community} />{/if}
				{:else if mod.tab === 'expressions'}
					<ExpressionsTab community={mod.community} />
				{:else if mod.tab === 'webhooks'}
					{#if mod.hooks}<ModHooks tab={mod.hooks} community={mod.community} />{/if}
				{:else if mod.tab === 'servers'}
					{#if mod.servers}<ModServers tab={mod.servers} community={mod.community} />{/if}
				{/if}
			</section>
		</div>
	{/if}
</Dialog>

<style>
	/* One size for every tab, so that the window stands still; a long tab scrolls. */
	.layout {
		display: flex;
		gap: 1.5rem;
		height: min(44rem, 75vh);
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
		border-radius: var(--h-radius-sm);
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
		min-height: 0;
	}
	nav,
	section {
		overflow-y: auto;
		/* Room for the focus ring of a field at the edge, which the scrolling would cut off. */
		margin: -5px;
		padding: 5px;
	}
	@media (max-width: 600px) {
		.layout {
			flex-direction: column;
			gap: 0.75rem;
		}
		nav {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: center;
			width: auto;
			overflow: visible;
		}
		nav small {
			width: 100%;
		}
	}
	.muted {
		color: var(--text-muted);
	}
	.notice {
		color: var(--danger);
	}
</style>
