<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- Settings, Servers (server administrators): the other servers, and blocking them. State: `AdminServers` (logic/servers.svelte.ts). -->
<script lang="ts">
	import { AdminServers } from '../logic/servers.svelte';
	import type { ServerInfo } from '../backend/types';
	import { counted, formatAgo } from '../logic/text';
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	const tab = new AdminServers(useApp().backend);
	$effect(() => {
		void tab.load();
	});
	const here = (s: ServerInfo) => `${s.people === 1 ? '1 person' : `${s.people} people`}, ${counted(s.members, 'member')} here`;
	const seen = (s: ServerInfo) => (s.lastSeen ? `Seen ${formatAgo(Date.now(), s.lastSeen)}` : 'Never seen');
</script>

<h1>Servers</h1>

{#if tab.selected}
	{@const s = tab.selected}
	<button class="btn" onclick={() => tab.open(null)}>‹ All servers</button>
	<div class="card" data-testid="server-detail">
		<strong class="domain">{s.domain}</strong>
		<span class="muted">{here(s)}</span>
		{#if s.reports > 0}<span class="reports">{counted(s.reports, 'report')}</span>{/if}
		<span class="muted">{seen(s)}</span>
		{#if s.blocked === 'config'}
			<span><span class="tag">Blocked</span> Set in the server's configuration</span>
		{:else if s.blocked === 'admin'}
			<span><span class="tag">Blocked</span>{#if s.coveredBy && s.coveredBy !== s.domain}&nbsp;Blocked with {s.coveredBy}{/if}</span>
			{#if s.note}<span class="muted">Note: {s.note}</span>{/if}
			<div><button class="btn" disabled={tab.busy} onclick={() => tab.unblock()}>{s.coveredBy === s.domain ? 'Unblock' : `Unblock ${s.coveredBy}`}</button></div>
		{:else}
			<div><button class="btn danger" onclick={() => tab.ask(s.domain)}>Block server</button></div>
		{/if}
		{#if tab.notice}<p class="error" role="alert">{tab.notice}</p>{/if}
	</div>
{:else}
	<p class="muted">Other servers this one has dealt with.</p>
	<input class="input" aria-label="Search servers" placeholder="Search servers" value={tab.search} oninput={(e) => tab.find(e.currentTarget.value)} autocomplete="off" />
	{#if tab.notice}<p class="error" role="alert">{tab.notice}</p>{/if}
	<div class="card">
		{#if tab.servers === null}
			<span class="muted">Loading...</span>
		{:else if tab.servers.length === 0}
			<span class="muted">No servers found.</span>
		{:else}
			<ul aria-label="Servers">
				{#each tab.servers as s (s.domain)}
					<li>
						<button class="server" onclick={() => tab.open(s)}>
							<span class="grow">
								<strong class="domain">{s.domain}</strong>
								<span class="muted block">{here(s)}</span>
							</span>
							<span class="right">
								{#if s.blocked !== 'no'}<span class="tag">Blocked</span>{/if}
								{#if s.reports > 0}<span class="reports block">{counted(s.reports, 'report')}</span>{/if}
								<span class="muted block">{seen(s)}</span>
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
	<button class="btn" onclick={() => tab.ask()}>Block another server</button>
{/if}

<Dialog bind:open={() => !!tab.form, (v) => { if (!v) tab.form = null; }} title="Block a server">
	{#if tab.form}
		{@const form = tab.form}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void tab.block();
			}}
		>
			{#if form.fixed}
				<strong class="domain">{form.domain}</strong>
			{:else}
				<div class="field">
					<label for="block-domain">Domain</label>
					<input id="block-domain" class="input" placeholder="example.org" bind:value={form.domain} autocomplete="off" autocapitalize="none" spellcheck="false" />
				</div>
			{/if}
			<label class="switch"><input type="checkbox" bind:checked={form.subdomains} /> Also everything under it</label>
			<div class="field">
				<label for="block-note">Note (optional)</label>
				<input id="block-note" class="input" bind:value={form.note} autocomplete="off" />
			</div>
			<p>Its people are signed out here at once and can't come back.</p>
			<p class="muted small">Messages they already have stay with them, and people here can still visit that server.</p>
			{#if form.error}<p class="error" role="alert">{form.error}</p>{/if}
			<button class="btn block-it" disabled={tab.busy || (!form.fixed && !form.domain.trim())}>{tab.busy ? 'Working...' : 'Block server'}</button>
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
	.server {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		min-height: 44px;
		padding: 0.4rem 0.5rem;
		border: 0;
		border-radius: var(--h-radius-md);
		background: none;
		color: var(--text);
		text-align: left;
	}
	.server:hover {
		background: var(--bg-hover);
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.domain {
		overflow-wrap: anywhere;
	}
	.right {
		text-align: right;
	}
	.block {
		display: block;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.small {
		font-size: 0.8rem;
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
	.switch {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 44px;
	}
	.block-it {
		background: var(--danger);
		border-color: var(--danger);
		color: var(--bg-raised);
	}
	/* A phone has no room for two columns: what is on the right goes under the name. */
	@media (max-width: 600px) {
		.server {
			flex-direction: column;
			align-items: stretch;
			gap: 0;
		}
		.right {
			display: flex;
			flex-wrap: wrap;
			column-gap: 0.75rem;
			text-align: left;
		}
	}
</style>
