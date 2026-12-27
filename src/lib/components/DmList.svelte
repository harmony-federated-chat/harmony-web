<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import Waiting from './Waiting.svelte';
	import { counted } from '../logic/text';
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import { dmPath } from '../logic/routes';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';

	let { onnavigate }: { onnavigate?: () => void } = $props();
	const app = useApp();
	const waiting = $derived(app.dmRequests.filter((r) => !r.ignored).length);
</script>

<div class="sidebar">
	<header><h2>Direct messages</h2></header>
	<button class="requests" onclick={() => (app.writing = '')}>
		<span>Write to somebody</span>
		<Icon name="plus" size={16} />
	</button>
	{#if app.dmRequests.length > 0}
		<button class="requests" onclick={() => app.prefs.openRequests()}>
			<span>Message requests</span>
			{#if waiting > 0}<span class="badge">{waiting}</span>{/if}
		</button>
	{/if}
	<div class="list" role="group" aria-label="Direct messages">
		{#each app.listedDms as dm (dm.id)}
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
				onclick={(e) => (app.lanes.sidebarClick(e, { community: null, channel: dm.id }) ? undefined : onnavigate?.())}
				onauxclick={(e) => app.lanes.sidebarClick(e, { community: null, channel: dm.id })}
			>
				{#if peer}
					<Avatar id={app.shownIn(dm.id, peer.id).seed} name={app.shownIn(dm.id, peer.id).name} size={32} presence={peer.presence} picture={app.shownIn(dm.id, peer.id).picture} />
				{:else}
					<Avatar id={dm.id} name={title} size={32} />
				{/if}
				<span class="name">
					{title}
					{#if dm.kind === 'group'}<small>{counted(dm.memberIds.length, 'member')}</small>{/if}
				</span>
				{#if u.unread > 0 && !active}
					<span class="badge">{u.unread}</span>
				{/if}
			</a>
		{:else}
			{#if app.filling}<Waiting />{:else}<p class="empty">No conversations yet.</p>{/if}
		{/each}
	</div>
</div>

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
		border-radius: var(--h-radius-sm);
		background: var(--bg-raised);
		color: var(--text);
		font-weight: 700;
		cursor: pointer;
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
		border-radius: var(--h-radius-md);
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
		background: var(--cta);
		color: var(--cta-text);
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
