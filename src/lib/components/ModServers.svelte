<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Servers tab of the community settings: which servers' people may take part. State: `CommunityServers` (logic/servers.svelte.ts). -->
<script lang="ts">
	import type { Id } from '../backend/types';
	import { shutOut } from '../logic/servers';
	import type { CommunityServers } from '../logic/servers.svelte';
	import { useApp } from '../state/context';

	let { tab, community }: { tab: CommunityServers; community: Id } = $props();
	const app = useApp();
	const MODES = [
		['open', 'Everyone'],
		['blocklist', 'Everyone except…'],
		['allowlist', 'Only these servers']
	] as const;

	const serverOf = (fid: string) => fid.split('@')[1] ?? '';
	/** Members a save would shut out; 0 also when not all of them are known. */
	const out = $derived.by(() => {
		const roster = app.roster[community];
		if (!tab.saved || !roster || app.loadFailed[community]) return 0;
		const own = serverOf(app.me?.handle ?? '');
		const home = app.communities.find((c) => c.id === community)?.host || own;
		const members = roster.members.map((m) => serverOf(app.users[m.userId]?.handle ?? '') || own);
		return shutOut(members, home, tab.saved, tab.draft);
	});
</script>

<h3>Servers</h3>
{#if tab.saved}
	<fieldset>
		<legend>Who can take part?</legend>
		{#each MODES as [mode, label] (mode)}
			<label class="radio"><input type="radio" name="federation-mode" checked={tab.mode === mode} onchange={() => tab.choose(mode)} /> {label}</label>
		{/each}
	</fieldset>
	{#if tab.mode !== 'open'}
		<ul aria-label="Servers">
			{#each tab.domains as domain (domain)}
				<li>
					<span class="grow">{domain}</span>
					<button class="btn" aria-label="Remove {domain}" onclick={() => tab.remove(domain)}>Remove</button>
				</li>
			{/each}
		</ul>
		<form
			class="row"
			onsubmit={(e) => {
				e.preventDefault();
				tab.add();
			}}
		>
			<input class="input" aria-label="Server domain" placeholder="example.org" bind:value={tab.typed} autocomplete="off" autocapitalize="none" spellcheck="false" />
			<button class="btn">Add</button>
		</form>
	{/if}
	{#if out > 0}<p class="warn">Saving shuts out {out === 1 ? '1 person who is a member' : `${out} people who are members`} now.</p>{/if}
	<div class="row">
		<button class="btn primary" disabled={tab.busy || !(tab.dirty || (tab.mode !== 'open' && tab.typed.trim()))} onclick={() => tab.save()}>{tab.busy ? 'Working...' : 'Save'}</button>
		<button class="btn" disabled={tab.busy || !tab.dirty} onclick={() => tab.reset()}>Reset</button>
	</div>
	{#if tab.note}<p class="muted" role="status">{tab.note}</p>{/if}
{:else if !tab.error}
	<p class="muted">Loading...</p>
{/if}
{#if tab.error}<p class="error" role="alert">{tab.error}</p>{/if}

<style>
	fieldset {
		border: 0;
		margin: 0 0 0.5rem;
		padding: 0;
	}
	.radio {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 44px;
	}
	ul {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
	}
	.grow {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.row {
		display: flex;
		gap: 0.5rem;
		margin: 0.5rem 0;
	}
	.row .input {
		flex: 1;
		min-width: 0;
	}
	.muted {
		color: var(--text-muted);
	}
	.warn {
		color: var(--warning);
	}
	.error {
		color: var(--danger);
	}
</style>
