<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The Audit log tab of the Moderate screen (desktop `view_moderation.rs`, `audit`). -->
<script lang="ts">
	import { useApp } from '../state/context';
	import type { AuditTab } from '../logic/modtabs.svelte';
	import { formatAgo } from '../logic/text';

	let { tab, community }: { tab: AuditTab; community: string } = $props();
	const app = useApp();
	const by = (actor: string) => (actor === 'system' ? "The host's rules" : app.shownIn(community, actor).name);
	const sub = (e: { target?: string; detail: string; reason?: string }) =>
		[e.target ? `on ${app.shownIn(community, e.target).name}` : '', e.detail, e.reason ? `reason: ${e.reason}` : ''].filter(Boolean).join(' · ');
</script>

<h3>Audit log</h3>
<p class="muted">What moderators and the host's rules did here, newest first.</p>
{#if tab.notice}<p class="note" role="status">{tab.notice}</p>{/if}
{#if !tab.page}
	<p class="muted">Loading the audit log...</p>
{:else}
	<ul aria-label="Audit log">
		{#each tab.page.items as e (e.id)}
			<li>
				<div class="line"><strong>{e.action}</strong><span>{by(e.actor)}</span><small class="muted">{formatAgo(Date.now(), e.at)}</small></div>
				{#if sub(e)}<small class="muted">{sub(e)}</small>{/if}
			</li>
		{:else}
			<li class="muted">Nothing recorded yet.</li>
		{/each}
	</ul>
	{#if tab.page.next}<button class="btn" onclick={() => tab.more()}>Older entries</button>{/if}
{/if}

<style>
	ul {
		list-style: none;
		margin: 0.5rem 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	li {
		padding: 0.5rem 0.75rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
	}
	.line {
		display: flex;
		gap: 0.75rem;
	}
	.line strong {
		width: 11rem;
		flex: none;
	}
	.line span {
		flex: 1;
	}
	.muted {
		color: var(--text-muted);
	}
</style>
