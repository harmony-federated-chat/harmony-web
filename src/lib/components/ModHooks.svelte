<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Webhooks tab of the Moderate screen (desktop `view_integrations.rs`). -->
<script lang="ts">
	import { useApp } from '../state/context';
	import type { HooksTab } from '../logic/modtabs.svelte';

	let { tab, community }: { tab: HooksTab; community: string } = $props();
	const app = useApp();
	const channels = $derived(app.manage.textChannels(community));
	const chosen = $derived(tab.channel ?? channels[0]?.id ?? null);
	const place = (id: string) => channels.find((c) => c.id === id)?.name;
	let copied = $state(false);
	async function copy() {
		if (!tab.created) return;
		await navigator.clipboard?.writeText(tab.created.url).catch(() => {});
		copied = true;
	}
</script>

<h3>Webhooks</h3>
<p class="muted">
	A webhook lets another program post into a channel with a link. Messages posted this way are not encrypted: the server and everyone who can see the channel can read them.
</p>
{#if tab.created}
	<div class="made" role="status">
		<strong>Webhook "{tab.created.webhook.name}" is ready</strong>
		<p class="warn">Anyone with this link can post. Messages are not encrypted.</p>
		<small class="muted">This is the only time the link is shown. Copy it now.</small>
		<div class="row">
			<input class="input" aria-label="Webhook link" readonly value={tab.created.url} />
			<button class="btn" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
			<button class="btn" onclick={() => { copied = false; tab.hide(); }}>Done</button>
		</div>
	</div>
{/if}
<form
	onsubmit={(e) => {
		e.preventDefault();
		void tab.create();
	}}
>
	<label>
		<small class="muted">Channel</small>
		<select class="input" aria-label="Channel" value={chosen} onchange={(e) => (tab.channel = e.currentTarget.value)}>
			{#each channels as c (c.id)}<option value={c.id}># {c.name}</option>{/each}
		</select>
	</label>
	<input class="input" aria-label="Webhook name" placeholder="Name, like Deploys" bind:value={tab.name} />
	<input class="input" aria-label="Picture address" placeholder="Picture address, https://... (optional)" bind:value={tab.avatar} />
	<button class="btn primary" disabled={tab.busy}>{tab.busy ? 'Making...' : 'Create webhook'}</button>
</form>
{#if tab.notice}<p class="note" role="alert">{tab.notice}</p>{/if}
<ul aria-label="Webhooks">
	{#each tab.hooks as h (h.id)}
		<li>
			{#if tab.renaming?.id === h.id}
				<input class="input grow" aria-label="New name" bind:value={tab.renaming.name} onkeydown={(e) => e.key === 'Enter' && tab.saveRename()} />
				<button class="btn" onclick={() => tab.saveRename()}>Save</button>
				<button class="btn" onclick={() => (tab.renaming = null)}>Cancel</button>
			{:else}
				<span class="grow"><strong>{h.name}</strong><br /><small class="muted"># {place(h.channel) ?? 'a channel'}</small></span>
				{#if tab.confirmDelete === h.id}
					<small class="muted">Delete it? Its link stops working.</small>
					<button class="btn danger" aria-label="Confirm delete {h.name}" onclick={() => tab.remove(h.id)}>Delete</button>
					<button class="btn" onclick={() => (tab.confirmDelete = null)}>Keep</button>
				{:else}
					<button class="btn" aria-label="Rename {h.name}" onclick={() => tab.startRename(h)}>Rename</button>
					<button class="btn" aria-label="Delete {h.name}" onclick={() => tab.askDelete(h.id)}>Delete</button>
				{/if}
			{/if}
		</li>
	{:else}
		<li class="muted">No webhooks yet.</li>
	{/each}
</ul>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin: 0.8rem 0;
	}
	.made {
		margin: 0.8rem 0;
		padding: 0.75rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
	}
	.row {
		display: flex;
		gap: 0.4rem;
		margin-top: 0.4rem;
	}
	.row input {
		flex: 1;
	}
	.warn {
		color: var(--warning);
		margin: 0.3rem 0;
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
	}
	.muted {
		color: var(--text-muted);
	}
</style>
