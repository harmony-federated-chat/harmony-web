<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';
	import MenuButton from './MenuButton.svelte';
	import { communityThreads } from '../logic/phoneviews';
	import { replyCount, replies, isUnread } from '../logic/threads.svelte';
	import { formatAgo } from '../logic/text';

	/** A phone's thread list: the active threads of every channel of the community. */
	let { communityId }: { communityId: string | undefined } = $props();
	const app = useApp();
	const channels = $derived(communityId ? (app.structure[communityId]?.channels ?? []) : []);

	$effect(() => {
		for (const c of channels) void app.threads.load(c.id);
	});
	const entries = $derived(communityThreads(channels, (c) => app.threads.list.of(c), (t) => app.threads.isArchived(t)));

	function open(id: string) {
		app.phoneView = null;
		const t = entries.find((e) => e.thread.id === id)?.thread;
		if (t) app.openThread(t);
	}
</script>

<section class="view" aria-label="Threads">
	<header>
		<MenuButton />
		<h2>Threads</h2>
		{#if communityId}<span class="sub">{app.community(communityId)?.name ?? ''}</span>{/if}
		<button class="icon-btn close" aria-label="Close threads" onclick={() => (app.phoneView = null)}><Icon name="x" /></button>
	</header>
	<ul>
		{#each entries as { thread, channelName } (thread.id)}
			<li>
				<button class="entry" onclick={() => open(thread.id)}>
					<span class="top">
						<strong>{thread.name}</strong>
						{#if isUnread(thread)}<span class="dot" aria-label="New messages"></span>{/if}
					</span>
					<small>#{channelName} · {app.nameAt(thread.channelId, thread.ownerId)} · {replies(replyCount(thread))} · {formatAgo(Date.now(), thread.lastActivity)}</small>
				</button>
			</li>
		{:else}
			<li class="empty">No active threads. Start one from a message's menu.</li>
		{/each}
	</ul>
</section>

<style>
	.view {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		min-width: 0;
		background: var(--bg-main);
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.45rem 0.5rem;
		border-bottom: 1px solid var(--border);
	}
	.close {
		margin-left: auto;
		flex: none;
	}
	h2 {
		margin: 0;
		font-size: 1.1rem;
	}
	.sub {
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0.25rem 0.5rem;
		overflow-y: auto;
		min-height: 0;
	}
	.entry {
		display: grid;
		gap: 0.15rem;
		width: 100%;
		min-height: 56px;
		padding: 0.5rem 0.6rem;
		border: 0;
		border-radius: var(--h-radius-md);
		background: transparent;
		color: var(--text);
		text-align: left;
	}
	.entry:hover {
		background: var(--bg-hover);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	small {
		color: var(--text-muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--danger);
	}
	.empty {
		padding: 1rem;
		color: var(--text-muted);
	}
</style>
