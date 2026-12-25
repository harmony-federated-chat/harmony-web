<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { counted } from '../logic/text';
	import { untrack } from 'svelte';
	import { useApp } from '../state/context';
	import { isUnread, replies, replyCount } from '../logic/threads.svelte';
	import { formatAgo } from '../logic/text';

	/** The main area of a forum channel (desktop `view_threads::forum`): its posts, newest
	 * activity first. A post opens in the thread lane. */
	let { channelId }: { channelId: string } = $props();
	const app = useApp();
	const t = app.threads;
	// A forum is fetched afresh when it is opened: events reach only the lists that were loaded.
	$effect(() => {
		const c = channelId;
		untrack(() => void t.load(c, true));
	});
	const posts = $derived(t.list.of(channelId));
</script>

<div class="forum">
	<div class="head">
		<span class="count">{counted(posts.length, 'post')}</span>
		{#if t.canCreate(channelId)}
			<button class="btn primary" onclick={() => t.askPost(channelId)}>New post</button>
		{/if}
	</div>
	<ul>
		{#if posts.length === 0}<li class="empty">No posts yet.</li>{/if}
		{#each posts as p (p.id)}
			<li>
				<button class="post" class:open={app.lanes.thread === p.id} onclick={() => app.openThread(p)}>
					<span class="top">
						<strong>{p.name}</strong>
						{#if isUnread(p)}<span class="dot" aria-label="New messages"></span>{/if}
					</span>
					<small>
						{app.nameAt(channelId, p.ownerId)} · {replies(replyCount(p))} · active {formatAgo(Date.now(), p.lastActivity)}{t.isArchived(p) ? ' · archived' : ''}{p.locked ? ' · locked' : ''}
					</small>
				</button>
			</li>
		{/each}
	</ul>
	{#if t.list.nextCursor(channelId) !== undefined}
		<button class="btn small more" onclick={() => t.more(channelId)}>Load more</button>
	{/if}
</div>

<style>
	.forum {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0.5rem 1rem;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.5rem 0;
	}
	.count,
	.empty {
		color: var(--text-muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.post {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		width: 100%;
		padding: 0.7rem 0.8rem;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--bg-raised);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.post:hover,
	.post.open {
		background: var(--bg-hover);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.top strong {
		flex: 1;
		font-size: 1rem;
	}
	small {
		color: var(--text-muted);
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--danger);
	}
	.more {
		align-self: flex-start;
		margin: 0.5rem 0;
	}
</style>
