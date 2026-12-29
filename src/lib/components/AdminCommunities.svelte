<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- Administration, Communities: closing, opening and deleting. State: `AdminCommunities` (logic/operator.svelte.ts). -->
<script lang="ts">
	import type { AdminCommunities } from '../logic/operator.svelte';
	import { counted, formatAgo } from '../logic/text';
	import CloseCommunityDialog from './CloseCommunityDialog.svelte';
	import Dialog from './Dialog.svelte';

	let { tab }: { tab: AdminCommunities } = $props();
	$effect(() => {
		void tab.load();
	});
	const ago = (t: number) => formatAgo(Date.now(), t);
</script>

{#if tab.selected}
	{@const c = tab.selected}
	<button class="btn" onclick={() => tab.show(null)}>‹ All communities</button>
	<div class="card" data-testid="community-detail">
		<strong class="wrap">{c.name}</strong>
		<span class="muted wrap">{c.owner ? `Owner: ${c.owner}` : 'No owner'}</span>
		<span class="muted">{counted(c.members, 'member')}, made {ago(c.created)}</span>
		{#if c.reports > 0}<span class="reports">{counted(c.reports, 'report')}</span>{/if}
		{#if c.closed}
			<span class="wrap"><span class="tag">Closed</span> {ago(c.closed.at)} by {c.closed.by}</span>
			{#if c.closed.note}<span class="muted wrap">Note: {c.closed.note}</span>{/if}
		{/if}
		<div class="acts">
			{#if c.closed}
				{#if c.owner}<button class="btn" disabled={tab.busy} onclick={() => tab.reopen()}>Open again</button>{/if}
				<button class="btn danger" onclick={() => tab.askDelete()}>Delete for good</button>
			{:else}
				<button class="btn danger" onclick={() => tab.askClose(c)}>Close community</button>
			{/if}
		</div>
		{#if tab.notice}<p class="error" role="alert">{tab.notice}</p>{/if}
	</div>
{:else}
	<input class="input" aria-label="Search communities" placeholder="Search communities" value={tab.search} oninput={(e) => tab.find(e.currentTarget.value)} autocomplete="off" />
	{#if tab.notice}<p class="error" role="alert">{tab.notice}</p>{/if}
	<div class="card">
		{#if tab.communities === null}
			<span class="muted">Loading...</span>
		{:else if tab.communities.length === 0}
			<span class="muted">No communities found.</span>
		{:else}
			<ul aria-label="Communities">
				{#each tab.communities as c (c.id)}
					<li>
						<button class="row" onclick={() => tab.show(c)}>
							<strong class="wrap">{c.name}</strong>
							<span class="under">
								<span class="muted">{counted(c.members, 'member')}</span>
								{#if c.reports > 0}<span class="reports">{counted(c.reports, 'report')}</span>{/if}
								{#if c.closed}<span class="tag">Closed</span>{/if}
							</span>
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

<CloseCommunityDialog {tab} />

<Dialog bind:open={() => !!tab.deleting, (v) => { if (!v) tab.deleting = null; }} title="Delete for good">
	{#if tab.deleting && tab.selected}
		{@const form = tab.deleting}
		{@const name = tab.selected.name}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void tab.delete();
			}}
		>
			<p class="wrap">Everything in <strong>{name}</strong> is deleted. This can't be undone.</p>
			<label class="field">
				<span>Type its name to confirm</span>
				<input class="input" aria-label="Type its name to confirm" bind:value={form.typed} autocomplete="off" />
			</label>
			{#if form.error}<p class="error" role="alert">{form.error}</p>{/if}
			<button class="btn delete-it" disabled={tab.busy || form.typed.trim() !== name}>{tab.busy ? 'Working...' : 'Delete for good'}</button>
		</form>
	{/if}
</Dialog>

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
		min-height: 44px;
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
	.under,
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.75rem;
	}
	.acts {
		gap: 0.5rem;
	}
	.wrap {
		overflow-wrap: anywhere;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.reports {
		color: var(--warning);
		font-size: 0.9rem;
	}
	.tag {
		color: var(--danger);
		font-size: 0.72rem;
		font-weight: 700;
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
	form {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	form p {
		margin: 0;
	}
	.field {
		display: grid;
		gap: 0.25rem;
	}
	.delete-it {
		background: var(--danger);
		border-color: var(--danger);
		color: var(--bg-raised);
	}
</style>
