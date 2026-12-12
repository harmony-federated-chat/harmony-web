<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import Avatar from './Avatar.svelte';
	import Composer from './Composer.svelte';
	import Icon from './Icon.svelte';
	import MemberList from './MemberList.svelte';
	import PinsPanel from './PinsPanel.svelte';
	import DeleteMessageDialog from './DeleteMessageDialog.svelte';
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

	$effect(() => {
		const id = conversationId;
		void app.open(id);
		return () => {
			if (app.activeId === id) app.activeId = null;
		};
	});

	let timeline: Timeline | undefined = $state();
	const pinCount = $derived(app.pinsOf(conversationId).length);

	const peer = $derived(peerId ? app.users[peerId] : undefined);
	const isChannel = $derived(!!communityId);
</script>

<svelte:head><title>{isChannel ? '#' : ''}{title} · Harmony</title></svelte:head>

<div class="chat">
	<div class="main">
		<header>
			<button class="icon-btn menu" aria-label="Open navigation" onclick={() => (app.navOpen = true)}>
				<Icon name="menu" />
			</button>
			{#if isChannel}
				<span class="hash"><Icon name="hash" size={20} /></span>
			{:else if peer}
				<Avatar id={peer.id} name={peer.displayName} size={28} presence={peer.presence} picture={{ user: peer.id }} />
			{/if}
			<h1>{title}</h1>
			{#if topic}<span class="topic" title={topic}>{topic}</span>{/if}
			<span class="spacer"></span>
			{#if !isChannel && !draft}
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
			<button
				class="icon-btn"
				aria-label="Pinned messages"
				title="Pinned messages{pinCount ? ` (${pinCount})` : ''}"
				aria-pressed={app.pinsOpen}
				onclick={() => (app.pinsOpen = !app.pinsOpen)}
			>
				<Icon name="pin" />
			</button>
			{#if isChannel}
				<button
					class="icon-btn"
					aria-label="Toggle member list"
					aria-pressed={app.membersOpen}
					onclick={() => (app.membersOpen = !app.membersOpen)}
				>
					<Icon name="users" />
				</button>
			{/if}
		</header>
		<Timeline bind:this={timeline} {conversationId} {title} />
		<Composer {conversationId} placeholder={isChannel ? `Message #${title}` : `Message ${title}`} />
	</div>

	{#if app.pinsOpen}
		<PinsPanel {conversationId} onjump={(id) => timeline?.jump(id)} />
	{/if}

	{#if communityId}
		{#if app.membersOpen}
			<button class="scrim" aria-label="Close member list" onclick={() => (app.membersOpen = false)}></button>
		{/if}
		<div class="members" class:open={app.membersOpen}>
			<MemberList {communityId} />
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
	.members {
		display: none;
	}
	.members.open {
		display: block;
	}
	.scrim {
		display: none;
	}
	@media (max-width: 1100px) {
		.members.open {
			position: absolute;
			right: 0;
			top: 0;
			bottom: 0;
			z-index: 20;
			box-shadow: var(--shadow);
		}
		.scrim {
			display: block;
			position: absolute;
			inset: 0;
			z-index: 19;
			border: 0;
			background: rgba(0, 0, 0, 0.45);
		}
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
