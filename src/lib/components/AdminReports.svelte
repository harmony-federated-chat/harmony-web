<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- Administration, Reports: the inbox. State: `AdminReports` (logic/operator.svelte.ts). -->
<script lang="ts">
	import type { AdminCommunities, AdminReports } from '../logic/operator.svelte';
	import type { AdminServers } from '../logic/servers.svelte';
	import { domainOfAddress, reportAbout, reportPlace, reportTitle } from '../logic/operator';
	import { counted, formatAgo } from '../logic/text';
	import { useApp } from '../state/context';
	import BlockServerDialog from './BlockServerDialog.svelte';
	import CloseCommunityDialog from './CloseCommunityDialog.svelte';

	let { tab, communities, servers, showPerson }: { tab: AdminReports; communities: AdminCommunities; servers: AdminServers; showPerson: (username: string) => void } = $props();
	const app = useApp();
	const own = $derived(domainOfAddress(app.me?.handle ?? ''));
	/** What was done from the report on the screen. */
	let done = $state<string | null>(null);
	$effect(() => {
		tab.close();
		void tab.load();
	});
	const ago = (t: number) => formatAgo(Date.now(), t);
</script>

{#if tab.selected}
	{@const r = tab.selected}
	<button class="btn" onclick={() => tab.close()}>‹ All reports</button>
	<div class="card" data-testid="report-detail">
		<strong>{reportTitle(r)}</strong>
		<span class="wrap">About {reportAbout(r)}</span>
		<span class="muted wrap">{reportPlace(r)}</span>
		<span class="muted wrap">Reported by {r.reporter}, {ago(r.created)}</span>
		{#if r.comment}<p class="wrap">Comment: {r.comment}</p>{/if}
		{#if r.sealed}
			<p class="muted">The message can't be shown: only the person who got it can read it.</p>
		{:else if r.messages.length}
			<small class="muted">{r.messages.length === 1 ? 'The message, as signed by its author' : 'The messages, as signed by their authors'}</small>
			{#each r.messages as m, i (i)}
				<blockquote>
					<strong>{m.author ?? 'unknown'}</strong>{#if m.at}<small class="muted">&nbsp;{ago(m.at)}</small>{/if}<br />{m.text || '(no text)'}
					{#if m.attachments}<small class="muted block">{counted(m.attachments, 'attachment')}</small>{/if}
				</blockquote>
			{/each}
		{/if}
		{#if r.status !== 'open'}
			<span class="muted wrap">{r.status === 'resolved' ? 'Dealt with' : 'Dismissed'}{r.by ? ` by ${r.by}` : ''}</span>
			{#if r.note}<span class="muted wrap">Note: {r.note}</span>{/if}
			<div class="acts"><button class="btn" disabled={tab.busy} onclick={() => tab.setStatus('open')}>Open again</button></div>
		{:else}
			<div class="acts">
				<button class="btn primary" disabled={tab.busy} onclick={() => tab.setStatus('resolved')}>Mark as dealt with</button>
				<button class="btn" disabled={tab.busy} onclick={() => tab.setStatus('dismissed')}>Dismiss</button>
			</div>
			<div class="acts">
				{#if r.domain && r.domain !== own}
					<button class="btn danger wrap" onclick={() => servers.ask(r.domain)}>Block {r.domain}</button>
				{/if}
				{#if r.community && !r.community.deleted}
					<button class="btn danger" onclick={() => communities.askClose(r.community!)}>Close community</button>
				{/if}
				{#if r.author && domainOfAddress(r.author) === own}
					<button class="btn" onclick={() => showPerson(r.author!.slice(0, r.author!.lastIndexOf('@')))}>Show person</button>
				{/if}
			</div>
		{/if}
		{#if done}<p class="muted wrap" role="status">{done}</p>{/if}
		{#if tab.notice}<p class="error" role="alert">{tab.notice}</p>{/if}
	</div>
{:else}
	<div class="views">
		{#each [['open', 'Open'], ['closed', 'Closed']] as const as [view, label] (view)}
			<button class="btn" class:on={tab.view === view} aria-pressed={tab.view === view} onclick={() => ((done = null), tab.list(view))}>{label}</button>
		{/each}
	</div>
	{#if tab.notice}<p class="error" role="alert">{tab.notice}</p>{/if}
	<div class="card">
		{#if tab.reports === null}
			<span class="muted">Loading...</span>
		{:else if tab.reports.length === 0}
			<span class="muted">{tab.view === 'open' ? 'No open reports.' : 'No closed reports.'}</span>
		{:else}
			<ul aria-label="Reports">
				{#each tab.reports as r (r.kind + r.id)}
					<li>
						<button class="row" onclick={() => ((done = null), tab.show(r))}>
							<span class="top"><strong>{reportTitle(r)}</strong><span class="muted">{ago(r.created)}</span></span>
							<span class="wrap">{reportAbout(r)}</span>
							<span class="muted wrap">{reportPlace(r)}{r.status === 'open' ? '' : r.status === 'resolved' ? ' · Dealt with' : ' · Dismissed'}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
		{#if tab.pages > 1}
			<div class="pager">
				<button class="btn" disabled={tab.page <= 1} onclick={() => tab.turn(tab.page - 1)}>Previous</button>
				<span class="muted">Page {tab.page} of {tab.pages}</span>
				<button class="btn" disabled={tab.page >= tab.pages} onclick={() => tab.turn(tab.page + 1)}>Next</button>
			</div>
		{/if}
	</div>
{/if}

<BlockServerDialog
	tab={servers}
	done={(domain) => {
		servers.open(null);
		done = `Blocked ${domain}.`;
	}}
/>
<CloseCommunityDialog tab={communities} done={(name) => (done = `Closed ${name}.`)} />

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin: 0.75rem 0;
		padding: 1rem 1.25rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-lg);
		background: var(--bg-raised);
	}
	.card p {
		margin: 0;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li + li {
		border-top: 1px solid var(--border);
	}
	.row {
		display: flex;
		flex-direction: column;
		width: 100%;
		padding: 0.5rem;
		border: 0;
		border-radius: var(--h-radius-md);
		background: none;
		color: var(--text);
		text-align: left;
	}
	.row:hover {
		background: var(--bg-hover);
	}
	.top {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.wrap {
		overflow-wrap: anywhere;
	}
	.block {
		display: block;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	blockquote {
		margin: 0;
		padding: 0.5rem 0.75rem;
		border-left: 3px solid var(--border);
		background: var(--bg-hover);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.views,
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.views .on {
		background: var(--accent-soft);
		font-weight: 600;
	}
	.error {
		color: var(--danger);
	}
	.pager {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
</style>
