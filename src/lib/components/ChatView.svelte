<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { swipes } from '../swipe-action';
	import type { Swipe } from '../logic/swipe';
	import { untrack } from 'svelte';
	import { useApp } from '../state/context';
	import type { Ctx, Lane } from '../logic/lanes';
	import Avatar from './Avatar.svelte';
	import Composer from './Composer.svelte';
	import DeleteMessageDialog from './DeleteMessageDialog.svelte';
	import ForumView from './ForumView.svelte';
	import Icon from './Icon.svelte';
	import LaneContent from './LaneContent.svelte';
	import LaneRow from './LaneRow.svelte';
	import Timeline from './Timeline.svelte';

	/** A channel in a community, or a direct conversation. */
	let {
		conversationId,
		title,
		topic,
		communityId,
		peerId,
		draft = false
	}: {
		conversationId: string;
		title: string;
		topic?: string;
		communityId?: string;
		peerId?: string;
		/** A DM with someone new: nothing exists until the first message. */
		draft?: boolean;
	} = $props();
	const app = useApp();
	const lanes = app.lanes;

	$effect(() => {
		const id = conversationId;
		void app.open(id);
		return () => {
			if (app.activeId === id) app.activeId = null;
		};
	});

	let timeline: Timeline | undefined = $state();
	let innerWidth = $state(0);
	$effect(() => {
		lanes.width = innerWidth;
	});
	const pinCount = $derived(app.pinsOf(conversationId).length);

	const myPersonaName = $derived.by(() => {
		const dm = app.dm(conversationId);
		return dm?.myPersona ? (dm.personas?.[app.meId ?? '']?.displayName || dm.myPersona) : null;
	});
	const peer = $derived(peerId ? app.users[peerId] : undefined);
	const isChannel = $derived(!!communityId);
	const kind = $derived(isChannel ? app.threads.kindOf(conversationId) : 'text');
	const ctx = $derived<Ctx>(!isChannel ? 'dm' : kind === 'forum' ? 'forum' : 'text');
	const unreadThreads = $derived(app.threads.list.unreadIn(conversationId));

	// A channel's threads load for the badge on the header button.
	$effect(() => {
		if (isChannel) void app.threads.load(conversationId);
	});
	// An open thread (the URL) shows in the thread lane; a forum has the lane only for a post.
	$effect(() => {
		const open = !!lanes.thread;
		const forum = kind === 'forum';
		// The lanes are written here, so they must not be read as a dependency (a loop otherwise).
		untrack(() => {
			if (open) lanes.open('threads');
			lanes.settle(forum, open);
		});
	});

	const announceNote = $derived(
		isChannel && kind === 'announcement' && !app.threads.canPostIn(conversationId)
			? 'Only members with permission to post announcements can write here. You can still react and discuss in threads.'
			: null
	);
	// A phone: swipe left from the right edge opens the member list; swipe right closes a panel.
	function onswipe(s: Swipe) {
		if (lanes.wide) return;
		const panel = lanes.panel as Lane | null;
		if (panel && s.dir === 'right') lanes.close(panel);
		else if (!panel && isChannel && s.dir === 'left' && s.fromRightEdge) lanes.open('members');
	}
	const LABELS: Record<string, string> = { threads: 'Threads', pins: 'Pinned messages', members: 'Members' };
</script>

<svelte:window bind:innerWidth />
<svelte:head><title>{isChannel ? '#' : ''}{title} · Harmony</title></svelte:head>

<div class="chat" use:swipes={onswipe}>
	<div class="main">
		<header>
			<button class="icon-btn menu" aria-label="Open navigation" onclick={() => (app.navOpen = true)}>
				<Icon name="menu" />
			</button>
			{#if isChannel}
				<span class="hash"><Icon name="hash" size={20} /></span>
			{:else if peer}
				<Avatar id={peer.id} name={app.shownIn(conversationId, peer.id).name} size={28} presence={peer.presence} picture={app.shownIn(conversationId, peer.id).picture} />
			{/if}
			<h1>{title}</h1>
			{#if topic}<span class="topic" title={topic}>{topic}</span>{/if}
			<span class="spacer"></span>
			{#if !isChannel && !draft}
				<button class="btn small" title="Which of your identities this chat shows" onclick={() => app.showAs({ kind: 'dmShown', id: conversationId })}>
					Show as: {myPersonaName ?? 'Your account'}
				</button>
				{@const on = app.prefs.receipts.sendsIn(conversationId)}
				{@const mine = app.prefs.receipts.choice(conversationId) !== undefined}
				<!-- Press: override the setting for this chat; press again: follow it. -->
				<button
					class="btn small"
					class:primary={mine}
					title="Whether others in this chat see how far you have read"
					onclick={() => app.prefs.setDmReceipts(conversationId, mine ? null : !on)}
				>
					Read receipts: {on ? 'on' : 'off'}{mine ? ' (this chat)' : ''}
				</button>
			{/if}
			{#if isChannel && kind !== 'forum'}
				<button
					class="icon-btn threads"
					aria-label="Threads"
					title="Threads{unreadThreads ? ' (new messages)' : ''}"
					aria-pressed={lanes.shown('threads')}
					onclick={() => lanes.toggle('threads')}
				>
					<Icon name="thread" />
					{#if unreadThreads > 0}<span class="dot" aria-hidden="true"></span>{/if}
				</button>
			{/if}
			<button
				class="icon-btn"
				aria-label="Pinned messages"
				title="Pinned messages{pinCount ? ` (${pinCount})` : ''}"
				aria-pressed={lanes.shown('pins')}
				onclick={() => lanes.toggle('pins')}
			>
				<Icon name="pin" />
			</button>
			{#if isChannel}
				<button class="icon-btn" aria-label="Toggle member list" aria-pressed={lanes.shown('members')} onclick={() => lanes.toggle('members')}>
					<Icon name="users" />
				</button>
			{/if}
		</header>
		{#if kind === 'forum'}
			<ForumView channelId={conversationId} />
		{:else}
			<Timeline bind:this={timeline} {conversationId} {title} />
			{#if announceNote}
				<p class="note">{announceNote}</p>
			{:else}
				<Composer {conversationId} placeholder={isChannel ? `Message #${title}` : `Message ${title}`} />
			{/if}
		{/if}
	</div>

	{#if lanes.wide}
		<LaneRow {conversationId} {communityId} {ctx} onjump={(id) => timeline?.jump(id)} />
	{:else if lanes.panel}
		{@const lane = lanes.panel as Lane}
		<button class="scrim" aria-label="Close panel" onclick={() => lanes.close(lane)}></button>
		<div class="panel">
			<header>
				<h2>{LABELS[lane] ?? ''}</h2>
				<button class="icon-btn" aria-label="Close {LABELS[lane]}" onclick={() => lanes.close(lane)}><Icon name="x" size={16} /></button>
			</header>
			<LaneContent {lane} {conversationId} {communityId} onjump={(id) => { lanes.close(lane); timeline?.jump(id); }} />
		</div>
	{/if}
</div>

<DeleteMessageDialog />

<style>
	.chat {
		display: flex;
		flex: 1;
		min-width: 0;
		min-height: 0;
		position: relative;
	}
	.main {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		height: 52px;
		padding: 0 1rem;
		flex: none;
		border-bottom: 1px solid var(--border);
	}
	h1 {
		margin: 0;
		font-size: 1.05rem;
		white-space: nowrap;
	}
	.hash {
		color: var(--text-faint);
		display: inline-flex;
	}
	.topic {
		min-width: 0;
		padding-left: 0.75rem;
		border-left: 1px solid var(--border);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.spacer {
		flex: 1;
	}
	.menu {
		display: none;
	}
	.note {
		margin: 0;
		padding: 0.9rem 1rem;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.threads {
		position: relative;
	}
	.dot {
		position: absolute;
		top: 4px;
		right: 4px;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--danger);
	}
	/* A narrow window has no lanes: the panel opens over the chat. */
	.scrim {
		position: absolute;
		inset: 0;
		z-index: 19;
		border: 0;
		background: rgba(0, 0, 0, 0.45);
	}
	.panel {
		position: absolute;
		right: 0;
		top: 0;
		bottom: 0;
		z-index: 20;
		display: flex;
		flex-direction: column;
		width: min(24rem, 100%);
		background: var(--bg-main);
		border-left: 1px solid var(--border);
		box-shadow: var(--shadow);
	}
	.panel header h2 {
		flex: 1;
		margin: 0;
		font-size: 1rem;
	}
	@media (max-width: 760px) {
		.menu {
			display: inline-grid;
		}
		.topic {
			display: none;
		}
		header {
			padding: 0 0.5rem;
		}
	}
</style>
