<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import { replyCount, replies, isUnread, renameEdit } from '../logic/threads.svelte';
	import { channelPath } from '../logic/routes';
	import { formatAgo } from '../logic/text';
	import type { ThreadInfo } from '../backend/types';
	import BlockedLine from './BlockedLine.svelte';
	import Composer from './Composer.svelte';
	import DeviceNote from './DeviceNote.svelte';
	import Timeline from './Timeline.svelte';

	/** The thread lane (desktop `view_threads::panel`): the channel's thread list, or the open
	 * thread with its messages and a composer. */
	let { channelId, communityId, screen = false }: { channelId: string; communityId: string; screen?: boolean } = $props();
	const app = useApp();
	const t = app.threads;

	$effect(() => {
		void t.load(channelId);
	});

	const openId = $derived(app.lanes.thread);
	const open = $derived(openId ? t.list.get(channelId, openId) : undefined);
	const archived = $derived(!!t.showArchived[channelId]);
	const list = $derived(archived ? t.list.of(channelId) : t.list.active(channelId, Date.now()));

	// The open thread: its messages load and count as read while the lane shows it.
	$effect(() => {
		const id = openId;
		if (!id) return;
		let stop: (() => void) | undefined;
		void t.ensure(channelId, id).then((info) => {
			if (info && app.lanes.thread === id) stop = app.watch(id);
		});
		return () => stop?.();
	});

	// A thread that is gone (deleted, or never there) closes.
	$effect(() => {
		if (openId && t.list.loaded(channelId) && !t.list.get(channelId, openId)) {
			app.lanes.navigate(channelPath(communityId, channelId), true);
		}
	});

	let renaming = $state<string | null>(null);
	function saveRename(info: ThreadInfo) {
		const edit = renameEdit(info.name, renaming ?? '');
		renaming = null;
		if (edit) void t.update(info, edit);
	}

	const note = $derived.by(() => {
		if (!open) return null;
		if (!t.canSend(channelId)) return "You can't write in threads here.";
		if (open.locked && !t.canManage(channelId)) return 'This thread is locked.';
		return null;
	});
	const isArchivedNow = $derived(open ? t.isArchived(open) : false);
	// A phone's thread screen pins the message the thread started from.
	/** A starter from a blocked person shown with "Show", until the thread is left. */
	let shownStarter = $state<string | null>(null);
	$effect(() => {
		void openId;
		shownStarter = null;
	});
	const starter = $derived(open?.origin ? app.conversations[channelId]?.messages.find((m) => m.id === open.origin) : undefined);
	const showList = () => app.lanes.navigate(channelPath(communityId, channelId));
</script>

{#snippet entry(info: ThreadInfo)}
	<li>
		<button class="entry" onclick={() => app.openThread(info)}>
			<span class="top">
				<strong>{info.name}</strong>
				{#if isUnread(info)}<span class="dot" aria-label="New messages"></span>{/if}
			</span>
			<small>
				{app.nameAt(channelId, info.ownerId)} · {replies(replyCount(info))} · {formatAgo(Date.now(), info.lastActivity)}{t.isArchived(info) ? ' · archived' : ''}{info.locked ? ' · locked' : ''}
			</small>
		</button>
	</li>
{/snippet}

{#if open}
	<div class="thread" data-pane>
		{#if !screen}
			<div class="bar">
				<button class="linklike" onclick={showList}>All threads</button>
			</div>
		{/if}
		{#if renaming !== null}
			<form class="rename" onsubmit={(e) => { e.preventDefault(); saveRename(open); }}>
				<input class="input" bind:value={renaming} aria-label="Thread name" maxlength="100" />
				<button class="btn small primary">Save</button>
				<button type="button" class="btn small" onclick={() => (renaming = null)}>Cancel</button>
			</form>
		{:else if !screen}
			<h3>{open.name}</h3>
		{/if}
		{#if screen && starter}
			{#if app.isHidden(starter) && shownStarter !== starter.id}
				<BlockedLine shows="starter-{starter.id}" onshow={() => (shownStarter = starter.id)} />
			{:else}
				<div class="starter" id="starter-{starter.id}" role="group" aria-label="Thread starter">
					<strong>{app.writerName(starter)}</strong>
					<span>{starter.content}</span>
					<DeviceNote message={starter} />
				</div>
			{/if}
		{/if}
		{#if t.canEdit(open)}
			<div class="tools">
				<button class="btn small" onclick={() => (renaming = open.name)}>Rename</button>
				<button class="btn small" onclick={() => t.update(open, { archived: !open.archived })}>{isArchivedNow ? 'Unarchive' : 'Archive'}</button>
				{#if t.canManage(channelId)}
					<button class="btn small" onclick={() => t.update(open, { locked: !open.locked })}>{open.locked ? 'Unlock' : 'Lock'}</button>
				{/if}
				<button class="btn small danger" onclick={() => (t.deleting = { channel: channelId, thread: open.id })}>Delete</button>
			</div>
		{/if}
		<Timeline conversationId={open.id} title={open.name} />
		{#if note}
			<p class="note">{note}</p>
		{:else}
			<Composer conversationId={open.id} placeholder={isArchivedNow ? 'Reply to unarchive' : screen ? 'Reply in thread' : 'Message the thread'} />
		{/if}
	</div>
{:else if openId && !t.list.loaded(channelId)}
	<p class="empty">Loading...</p>
{:else}
	<div class="list">
		<ul>
			{#each list as info (info.id)}{@render entry(info)}{/each}
			{#if list.length === 0}
				<li class="empty">{archived ? 'No threads.' : 'No active threads. Start one from a message\'s menu.'}</li>
			{/if}
		</ul>
		{#if t.list.nextCursor(channelId) !== undefined}
			<button class="btn small more" onclick={() => t.more(channelId)}>Load more</button>
		{/if}
		<button class="linklike toggle" onclick={() => (t.showArchived[channelId] = !archived)}>
			{archived ? 'Hide archived' : 'Show archived'}
		</button>
	</div>
{/if}

<style>
	.list,
	.thread {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		min-width: 0;
	}
	.list {
		overflow-y: auto;
		padding: 0.5rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.entry {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		width: 100%;
		padding: 0.45rem 0.55rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.entry:hover {
		background: var(--bg-hover);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.top strong {
		flex: 1;
		font-size: 0.9rem;
		overflow: hidden;
		text-overflow: ellipsis;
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
	.empty,
	.note {
		margin: 0.6rem;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.more,
	.toggle {
		align-self: flex-start;
		margin: 0.4rem 0.5rem;
	}
	.starter {
		display: grid;
		gap: 0.1rem;
		flex: none;
		max-height: 30%;
		overflow-y: auto;
		margin: 0.4rem 0.5rem;
		padding: 0.5rem 0.7rem;
		border-left: 3px solid var(--accent);
		border-radius: var(--h-radius-sm);
		background: var(--bg-hover);
		font-size: 0.9rem;
		overflow-wrap: anywhere;
	}
	.bar {
		padding: 0.4rem 0.75rem 0;
	}
	h3 {
		margin: 0.3rem 0.75rem;
		font-size: 1rem;
		overflow-wrap: anywhere;
	}
	.rename {
		display: flex;
		gap: 0.3rem;
		padding: 0.3rem 0.75rem;
	}
	.rename .input {
		flex: 1;
		min-width: 0;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		padding: 0 0.75rem 0.4rem;
		border-bottom: 1px solid var(--border);
	}
	.linklike {
		border: 0;
		background: none;
		color: var(--accent);
		font: inherit;
		font-size: 0.85rem;
		cursor: pointer;
		padding: 0;
	}
</style>
