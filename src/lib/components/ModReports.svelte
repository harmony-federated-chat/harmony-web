<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Reports tab of the Moderate screen (desktop `view_moderation.rs`, `reports`). -->
<script lang="ts">
	import { useApp } from '../state/context';
	import { reasonLabel, isOpen, type ReportsTab } from '../logic/modtabs.svelte';
	import { formatAgo } from '../logic/text';

	let { tab, community }: { tab: ReportsTab; community: string } = $props();
	const app = useApp();
	const perms = $derived(app.permsOf(community));
	const r = $derived(tab.selectedReport());
	const who = (id?: string) => (id ? app.shownIn(community, id).name : 'unknown');
</script>

<div class="head">
	<h3>Reports</h3>
	<label><input type="checkbox" bind:checked={tab.onlyOpen} /> Only open</label>
</div>
{#if !tab.reports}
	<p class="muted">Loading reports...</p>
{:else}
	<div class="cols">
		<ul class="list" aria-label="Reports">
			{#each tab.visible() as x (x.id)}
				<li>
					<button class:on={tab.selected === x.id} onclick={() => (tab.selected = x.id)}>
						<strong>{reasonLabel(x.reason)} from {who(x.reporter)}</strong>
						<small class="muted">{x.rule ? `rule "${x.rule}" · ` : ''}{isOpen(x) ? formatAgo(Date.now(), x.createdAt) : x.status}</small>
					</button>
				</li>
			{:else}
				<li class="muted">No reports.</li>
			{/each}
		</ul>
		<div class="detail">
			{#if !r}
				<p class="muted">Choose a report.</p>
			{:else}
				<h4>{reasonLabel(r.reason)} ({r.status})</h4>
				<p class="muted">Reported by {who(r.reporter)}</p>
				{#if r.rule}<p class="muted">Caught by the rule "{r.rule}".</p>{/if}
				{#if r.comment}<p class="muted">Comment: {r.comment}</p>{/if}
				<small class="muted">The message, as signed by its author</small>
				<blockquote><strong>{who(r.author)}</strong><br />{r.evidence ?? '(no text)'}</blockquote>
				{#if isOpen(r)}
					<div class="acts">
						<button class="btn" disabled={tab.busy} onclick={() => tab.act('dismiss')}>Dismiss</button>
						<button class="btn" disabled={tab.busy} onclick={() => tab.act('resolve')}>Mark dealt with</button>
						{#if r.message}<button class="btn" disabled={tab.busy} onclick={() => tab.act('deleteMessage')}>Delete message</button>{/if}
						{#if perms.kick && r.author}
							<button class="btn" disabled={tab.busy} onclick={() => tab.act({ timeout: 3600 })}>Time out 1 h</button>
							<button class="btn" disabled={tab.busy} onclick={() => tab.act('kick')}>Kick</button>
						{/if}
						{#if perms.ban && r.author}<button class="btn danger" disabled={tab.busy} onclick={() => tab.act('ban')}>Ban {who(r.author)}</button>{/if}
					</div>
					{#if tab.busy}<p class="muted">Working...</p>{/if}
				{/if}
			{/if}
			{#if tab.notice}<p class="note" role="status">{tab.notice}</p>{/if}
		</div>
	</div>
{/if}

<style>
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
	.cols {
		display: flex;
		gap: 1rem;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		width: 16rem;
		flex: none;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.list button {
		width: 100%;
		display: flex;
		flex-direction: column;
		text-align: left;
		padding: 0.4rem 0.6rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text);
	}
	.list button:hover,
	.list button.on {
		background: var(--bg-hover);
	}
	.detail {
		flex: 1;
		min-width: 0;
	}
	blockquote {
		margin: 0.3rem 0 0.8rem;
		padding: 0.5rem 0.75rem;
		border-left: 3px solid var(--border);
		background: var(--bg-hover);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.muted {
		color: var(--text-muted);
	}
	.note {
		margin-top: 0.6rem;
	}
</style>
