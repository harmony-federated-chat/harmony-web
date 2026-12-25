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
	import ReadersButton from './ReadersButton.svelte';
	import ThreadsLane from './ThreadsLane.svelte';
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
	const online = $derived(
		communityId ? (app.roster[communityId]?.members ?? []).filter((m) => (app.users[m.userId]?.presence ?? 'offline') !== 'offline').length : 0
	);
	const openThread = $derived(lanes.thread && communityId ? app.threads.list.get(conversationId, lanes.thread) : undefined);
	const peer = $derived(peerId ? app.users[peerId] : undefined);
	/** A DM that can be called: the host of the chat has voice. */
	let callable = $state(false);
	$effect(() => {
		const id = conversationId;
		callable = false;
		if (communityId || draft || !app.voice.supported) return;
		void app.voice.canJoin(id).then((ok) => {
			if (id === conversationId) callable = ok;
		});
	});
	const liveCall = $derived(!communityId && callable ? app.voice.callIn(conversationId) : undefined);
	const inThisCall = $derived(app.voice.current?.channel === conversationId);
	const isChannel = $derived(!!communityId);
	const kind = $derived(isChannel ? app.threads.kindOf(conversationId) : 'text');
	const isGroup = $derived(!isChannel && app.dm(conversationId)?.kind === 'group');
	const ctx = $derived<Ctx>(!isChannel ? (isGroup ? 'group' : 'dm') : kind === 'forum' ? 'forum' : 'text');
	const unreadThreads = $derived(app.threads.list.unreadIn(conversationId));

	// "Show as" is for those who have a persona: asked for with each conversation.
	$effect(() => {
		if (!isChannel && !draft && conversationId) untrack(() => void app.personas.load());
	});
	const hasPersona = $derived(!!myPersonaName || (app.personas.list?.length ?? 0) > 0);

	/** The conversation's menu (read receipts). */
	let menuOpen = $state(false);
	let menuRoot = $state<HTMLElement>();
	let menuItem = $state<HTMLButtonElement>();
	$effect(() => {
		void conversationId;
		menuOpen = false;
	});
	$effect(() => menuItem?.focus());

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
		else if (!panel && (isChannel || isGroup) && s.dir === 'left' && s.fromRightEdge) lanes.open('members');
	}
	const LABELS: Record<string, string> = { threads: 'Threads', pins: 'Pinned messages', members: 'Members' };
</script>

<svelte:window bind:innerWidth onclickcapture={(e) => menuOpen && !e.composedPath().includes(menuRoot!) && (menuOpen = false)} />
<svelte:head><title>{isChannel ? '#' : ''}{title} · Harmony</title></svelte:head>

<div class="chat" use:swipes={onswipe}>
	<div class="main" data-pane>
		<header>
			<button class="icon-btn menu" aria-label="Back" title="Channels and communities" onclick={() => (app.navOpen = true)}>
				<Icon name="left" />
			</button>
			{#if isChannel}
				<span class="hash"><Icon name="hash" size={20} /></span>
			{:else if peer}
				<Avatar id={peer.id} name={app.shownIn(conversationId, peer.id).name} size={28} presence={peer.presence} picture={app.shownIn(conversationId, peer.id).picture} />
			{/if}
			<div class="heading">
				<h1>{title}</h1>
				<!-- A phone: the line under the name (the topic is a line of its own on a desktop). -->
				{#if isChannel}<span class="online">{online} online</span>{/if}
			</div>
			{#if communityId && app.channel(communityId, conversationId)?.private}
				{#key conversationId}<ReadersButton channel={conversationId} community={communityId} />{/key}
			{/if}
			{#if topic}<span class="topic" title={topic}>{topic}</span>{/if}
			<span class="spacer"></span>
			{#if callable && !isChannel}
				{#if inThisCall}
					<span class="incall" role="status">{app.voice.current?.calling ? app.voice.current.text : 'In the call'}</span>
				{:else if liveCall}
					<button class="btn small primary" title="A call is going on in this chat" onclick={() => app.voice.accept(conversationId)}>
						<Icon name="phone" size={16} /> Join call
					</button>
				{:else}
					<button class="icon-btn" aria-label="Start a call" title="Start a call" onclick={() => app.voice.startCall(conversationId)}>
						<Icon name="phone" />
					</button>
				{/if}
			{/if}
			{#if !isChannel && !draft}
				{#if hasPersona}
					<button class="btn small chatbtn" title="Which of your identities this chat shows" aria-label={`Show as: ${myPersonaName ?? 'Your account'}`} onclick={() => app.showAs({ kind: 'dmShown', id: conversationId })}>
						<span class="wordy">Show as: </span>{myPersonaName ?? 'Your account'}
					</button>
				{/if}
				<!-- svelte-ignore a11y_no_static_element_interactions (Escape, from the button or the menu) -->
				<div class="convmenu" bind:this={menuRoot} onkeydown={(e) => e.key === 'Escape' && menuOpen && (e.stopPropagation(), (menuOpen = false), menuRoot?.querySelector('button')?.focus())}>
					<button class="icon-btn" aria-label="Conversation menu" title="Conversation menu" aria-haspopup="menu" aria-expanded={menuOpen} onclick={() => (menuOpen = !menuOpen)}>…</button>
					{#if menuOpen}
						{@const on = app.prefs.receipts.sendsIn(conversationId)}
						{@const mine = app.prefs.receipts.choice(conversationId) !== undefined}
						<ul role="menu">
							<li>
								<!-- Press: override the setting for this chat; press again: follow it. -->
								<button
									bind:this={menuItem}
									role="menuitemcheckbox"
									aria-checked={on}
									title="Whether others in this chat see how far you have read"
									onclick={() => app.prefs.setDmReceipts(conversationId, mine ? null : !on)}
								>
									Read receipts: {on ? 'on' : 'off'}{mine ? ' (this chat)' : ''}
								</button>
							</li>
						</ul>
					{/if}
				</div>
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
			<button class="icon-btn search" aria-label="Search" onclick={() => (app.phoneView = 'search')}>
				<Icon name="search" />
			</button>
			{#if isChannel || isGroup}
				<button class="icon-btn" aria-label="Toggle member list" aria-pressed={lanes.shown('members')} onclick={() => lanes.toggle('members')}>
					<Icon name="users" />
				</button>
			{/if}
		</header>
		{#if kind === 'forum'}
			<ForumView channelId={conversationId} />
		{:else}
			<Timeline bind:this={timeline} {conversationId} {title} />
			{#if app.voice.notice?.channel === conversationId}
				<p class="note" role="status">
					{app.voice.notice.text}
					<button class="icon-btn small" aria-label="Dismiss" title="Dismiss" onclick={() => app.voice.dismissNotice()}><Icon name="x" size={14} /></button>
				</p>
			{/if}
			{@const asked = isChannel ? null : app.requestNoteOf(conversationId)}
			{#if asked}<p class="note" role="status">{asked}</p>{/if}
			{@const left = isChannel ? null : app.notAskedOf(conversationId)}
			{#if left}
				<p class="note" role="status">{left} <button type="button" class="btn" onclick={() => app.askAgain(conversationId)}>Ask again</button></p>
			{/if}
			{#if announceNote}
				<p class="note">{announceNote}</p>
			{:else}
				<Composer primary {conversationId} placeholder={isChannel ? `Message #${title}` : `Message ${title}`} />
			{/if}
		{/if}
	</div>

	{#if lanes.wide}
		<LaneRow {conversationId} {communityId} {ctx} onjump={(id) => timeline?.jump(id)} />
	{:else if lanes.thread && communityId}
		<!-- A phone: the open thread is a screen of its own, over the channel. -->
		<section class="threadscreen" aria-label="Thread">
			<header>
				<button class="icon-btn" aria-label="Back" onclick={() => lanes.close('threads')}><Icon name="left" /></button>
				<h2>{openThread?.name ?? 'Thread'}</h2>
			</header>
			<ThreadsLane channelId={conversationId} {communityId} screen />
		</section>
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
		overflow: hidden;
		text-overflow: ellipsis;
	}
	/* The buttons keep their size; the title gives way, and the wordy buttons lose their wording. */
	header > :global(.btn),
	header > :global(.icon-btn) {
		flex: none;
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
	.convmenu {
		position: relative;
		flex: none;
	}
	.convmenu ul {
		position: absolute;
		z-index: 30;
		top: 100%;
		right: 0;
		width: max-content;
		margin: 0;
		padding: 0.3rem;
		list-style: none;
		background: var(--bg-raised);
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		box-shadow: var(--shadow);
	}
	.convmenu ul button {
		width: 100%;
		padding: 0.35rem 0.55rem;
		border: 0;
		border-radius: 5px;
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.convmenu ul button:hover {
		background: var(--bg-hover);
	}
	.incall {
		font-size: 0.85em;
		opacity: 0.8;
		padding: 0 8px;
	}
	.spacer {
		flex: 1;
	}
	.menu,
	.search,
	.online {
		display: none;
	}
	.heading {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 0 1 auto;
	}
	@media (max-width: 900px) {
		.wordy {
			display: none;
		}
	}
	/* A phone has no room for the two per-chat buttons beside the title and the call button:
	   the header wraps them onto a second row instead of hiding them. */
	@media (max-width: 520px) {
		header {
			flex-wrap: wrap;
			height: auto;
			min-height: 52px;
			row-gap: 0.3rem;
			padding: 0.45rem 1rem;
		}
	}
	.threadscreen {
		position: absolute;
		inset: 0;
		z-index: 21;
		display: flex;
		flex-direction: column;
		min-height: 0;
		background: var(--bg-main);
	}
	.threadscreen header h2 {
		margin: 0;
		font-size: 1.05rem;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
		background: var(--scrim);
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
		.menu,
		.search {
			display: inline-grid;
		}
		.online {
			display: block;
			color: var(--text-muted);
			font-size: 0.75rem;
		}
		h1 {
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.heading {
			flex: 1;
		}
		.spacer {
			display: none;
		}
		header {
			gap: 0.25rem;
		}
		header :global(.icon-btn) {
			flex: none;
		}
		.topic {
			display: none;
		}
		header {
			padding: 0 0.5rem;
		}
	}
</style>
