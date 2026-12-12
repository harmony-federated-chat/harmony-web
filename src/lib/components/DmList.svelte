<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import { dmPath } from '../logic/routes';
	import Avatar from './Avatar.svelte';
	import Dialog from './Dialog.svelte';
	import { goto } from '$app/navigation';

	let { onnavigate }: { onnavigate?: () => void } = $props();
	const app = useApp();
	let requestsOpen = $state(false);
	const waiting = $derived(app.dmRequests.filter((r) => !r.ignored).length);

	async function accept(id: string) {
		try {
			const dm = await app.acceptDmRequest(id);
			if (app.dmRequests.length === 0) requestsOpen = false;
			onnavigate?.();
			await goto(dmPath(dm.id));
		} catch (e) {
			app.error = e instanceof Error ? e.message : String(e);
		}
	}
</script>

<div class="sidebar">
	<header><h2>Direct messages</h2></header>
	{#if app.dmRequests.length > 0}
		<button class="requests" onclick={() => (requestsOpen = true)}>
			<span>Message requests</span>
			{#if waiting > 0}<span class="badge">{waiting}</span>{/if}
		</button>
	{/if}
	<div class="list" role="group" aria-label="Direct messages">
		{#each app.dms as dm (dm.id)}
			{@const u = app.unreadFor(dm.id)}
			{@const active = page.params.dm === dm.id}
			{@const peer = app.dmPeer(dm)}
			{@const title = app.dmTitle(dm)}
			<a
				class="dm"
				class:active
				class:unread={u.unread > 0 && !active}
				href={dmPath(dm.id)}
				aria-current={active ? 'page' : undefined}
				aria-label="{title}{u.unread ? `, ${u.unread} unread` : ''}"
				onclick={() => onnavigate?.()}
			>
				{#if peer}
					<Avatar id={peer.id} name={peer.displayName} size={32} presence={peer.presence} picture={{ user: peer.id }} />
				{:else}
					<Avatar id={dm.id} name={title} size={32} />
				{/if}
				<span class="name">
					{title}
					{#if dm.kind === 'group'}<small>{dm.memberIds.length} members</small>{/if}
				</span>
				{#if u.unread > 0 && !active}
					<span class="badge">{u.unread}</span>
				{/if}
			</a>
		{:else}
			<p class="empty">No conversations yet. Open a member's profile in a community to say hello.</p>
		{/each}
	</div>
</div>

<!-- The desktop's message requests dialog (view/dialog/dm.rs). Ignore and block follow later. -->
<Dialog bind:open={requestsOpen} title="Message requests">
	<div class="requests-list">
		{#each app.dmRequests as r (r.id)}
			<div class="request">
				<Avatar id={r.from} name={r.name} size={32} picture={{ user: r.from }} />
				<div class="what">
					<strong>{r.name}</strong>
					<small>{r.from}</small>
					{#if r.text}<p>{r.text}</p>{/if}
					<small class="faint">Unverified until you accept</small>
				</div>
				<button class="btn primary" onclick={() => accept(r.id)}>Accept</button>
			</div>
		{:else}
			<p class="empty">No requests.</p>
		{/each}
	</div>
</Dialog>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		min-height: 0;
		flex: 1;
	}
	header {
		display: flex;
		align-items: center;
		height: 52px;
		padding: 0 1rem;
		border-bottom: 1px solid var(--border);
		flex: none;
	}
	.requests {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 8px 8px 0;
		padding: 8px 10px;
		border: 0;
		border-radius: 6px;
		background: var(--bg-raised);
		color: var(--text);
		font-weight: 700;
		cursor: pointer;
	}
	.requests-list {
		display: grid;
		gap: 10px;
		min-width: min(420px, 80vw);
	}
	.request {
		display: flex;
		align-items: flex-start;
		gap: 10px;
	}
	.request .what {
		display: grid;
		flex: 1;
		gap: 2px;
	}
	.request p {
		margin: 4px 0;
	}
	.faint {
		color: var(--text-faint);
	}
	h2 {
		margin: 0;
		font-size: 1rem;
	}
	.list {
		flex: 1;
		overflow-y: auto;
		padding: 0.5rem;
	}
	.dm {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.4rem 0.5rem;
		border-radius: 8px;
		color: var(--text-muted);
		text-decoration: none;
	}
	.dm:hover {
		background: var(--bg-hover);
	}
	.dm.active {
		background: var(--accent-soft);
		color: var(--text);
	}
	.dm.unread {
		color: var(--text);
		font-weight: 600;
	}
	.name {
		flex: 1;
		min-width: 0;
		display: grid;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		line-height: 1.2;
	}
	small {
		color: var(--text-faint);
		font-weight: 400;
	}
	.badge {
		min-width: 18px;
		padding: 0 5px;
		border-radius: 9px;
		background: var(--danger);
		color: #fff;
		font-size: 0.7rem;
		font-weight: 700;
		line-height: 18px;
		text-align: center;
	}
	.empty {
		padding: 1rem;
		color: var(--text-faint);
		font-size: 0.9rem;
	}
</style>
