<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- Settings, Administration (server administrators): the tabs People, Reports, Communities and Servers. -->
<script lang="ts">
	import { AdminCommunities, AdminReports } from '../logic/operator.svelte';
	import { AdminServers } from '../logic/servers.svelte';
	import { useApp } from '../state/context';
	import AdminCommunitiesTab from './AdminCommunities.svelte';
	import AdminReportsTab from './AdminReports.svelte';
	import AdminSection from './AdminSection.svelte';
	import AdminServersTab from './AdminServers.svelte';

	let { me, demoted }: { me: string | null; demoted: () => void } = $props();
	const app = useApp();
	const reports = new AdminReports(app.backend);
	const communities = new AdminCommunities(app.backend);
	const servers = new AdminServers(app.backend);
	let tab = $state<'people' | 'reports' | 'communities' | 'servers'>('people');
	/** Somebody to show under People, asked for by a report. */
	let person = $state<string | null>(null);
	// For the number on the tab.
	$effect(() => {
		void reports.load();
	});
	const TABS = [
		['people', 'People'],
		['reports', 'Reports'],
		['communities', 'Communities'],
		['servers', 'Servers']
	] as const;
</script>

<h1>Administration</h1>
<p class="muted">Only server administrators see this.</p>
<div class="tabs" role="tablist" aria-label="Administration">
	{#each TABS as [id, label] (id)}
		<button role="tab" aria-selected={tab === id} onclick={() => ((person = null), (tab = id))}>
			{label}{#if id === 'reports' && reports.open > 0}<span class="count">{reports.open}</span>{/if}
		</button>
	{/each}
</div>

{#if tab === 'people'}
	<AdminSection {me} {demoted} {person} />
{:else if tab === 'reports'}
	<AdminReportsTab
		tab={reports}
		{communities}
		{servers}
		showPerson={(username) => {
			person = username;
			tab = 'people';
		}}
	/>
{:else if tab === 'communities'}
	<AdminCommunitiesTab tab={communities} />
{:else}
	<AdminServersTab tab={servers} />
{/if}

<style>
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.tabs {
		display: flex;
		border-bottom: 1px solid var(--border);
		margin-bottom: 0.75rem;
	}
	.tabs button {
		flex: 1 0 auto;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
		min-height: 44px;
		padding: 0.3rem 0.25rem;
		border: 0;
		border-bottom: 2px solid transparent;
		border-radius: 0;
		background: none;
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.tabs button[aria-selected='true'] {
		border-bottom-color: var(--accent);
		color: var(--text);
		font-weight: 600;
	}
	.count {
		min-width: 1.2rem;
		padding: 0 0.3rem;
		border-radius: 1rem;
		background: var(--accent-soft);
		color: var(--text);
		font-size: 0.75rem;
	}
</style>
