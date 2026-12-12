<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import { channelPath } from '../logic/routes';
	import Icon from './Icon.svelte';
	import Dialog from './Dialog.svelte';

	let { communityId, onnavigate }: { communityId: string; onnavigate?: () => void } = $props();
	const app = useApp();

	const community = $derived(app.community(communityId));
	const struct = $derived(app.structure[communityId]);
	/** The community's banner above the channel list, once loaded. */
	const bannerUrl = $derived(app.pictureUrl({ community: communityId, kind: 'banner' }));
	const categories = $derived([...(struct?.categories ?? [])].sort((a, b) => a.position - b.position));
	const uncategorised = $derived(
		(struct?.channels ?? []).filter((c) => !c.categoryId).sort((a, b) => a.position - b.position)
	);
	const channelsOf = (catId: string) =>
		(struct?.channels ?? []).filter((c) => c.categoryId === catId).sort((a, b) => a.position - b.position);

	let inviteOpen = $state(false);
	let inviteLink = $state('');
	let copied = $state(false);
	let channelOpen = $state(false);
	let newName = $state('');
	let newCategory = $state<string>('');

	async function openInvite() {
		const code = await app.backend.createInvite(communityId);
		inviteLink = `${location.origin}/invite/${code}`;
		copied = false;
		inviteOpen = true;
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(inviteLink);
			copied = true;
		} catch {
			copied = false;
		}
	}

	function openCreate(catId?: string) {
		newName = '';
		newCategory = catId ?? categories[0]?.id ?? '';
		channelOpen = true;
	}

	async function createChannel(e: SubmitEvent) {
		e.preventDefault();
		if (!newName.trim()) return;
		const ch = await app.createChannel(communityId, newName.trim(), newCategory || null);
		channelOpen = false;
		void goto(channelPath(communityId, ch.id));
		onnavigate?.();
	}
</script>

{#snippet channelLink(ch: { id: string; name: string })}
	{@const u = app.unreadFor(ch.id)}
	{@const active = page.params.channel === ch.id}
	<a
		class="chan"
		class:active
		class:unread={u.unread > 0 && !active}
		href={channelPath(communityId, ch.id)}
		aria-current={active ? 'page' : undefined}
		aria-label="{ch.name}{u.unread ? `, ${u.unread} unread${u.mentions ? `, ${u.mentions} mentions` : ''}` : ''}"
		onclick={() => onnavigate?.()}
	>
		<Icon name="hash" size={16} />
		<span class="name">{ch.name}</span>
		{#if u.mentions > 0}
			<span class="badge">{u.mentions}</span>
		{/if}
	</a>
{/snippet}

<div class="sidebar">
	{#if bannerUrl}
		<img class="banner" src={bannerUrl} alt="" />
	{/if}
	<header>
		<h2>{community?.name ?? '…'}</h2>
		<button class="icon-btn" aria-label="Invite people" title="Invite people" onclick={openInvite}>
			<Icon name="link" />
		</button>
		{#if app.canManageExpressions(communityId)}
			<button class="icon-btn" aria-label="Emoji and stickers" title="Emoji and stickers" onclick={() => (app.expressionsOpen = communityId)}>
				<Icon name="smile" />
			</button>
		{/if}
		<button class="icon-btn" aria-label="Create a channel" title="Create a channel" onclick={() => openCreate()}>
			<Icon name="plus" />
		</button>
	</header>
	<div class="list" role="group" aria-label="Channels">
		{#each uncategorised as ch (ch.id)}
			{@render channelLink(ch)}
		{/each}
		{#each categories as cat (cat.id)}
			{@const closed = app.collapsed[cat.id]}
			<section>
				<div class="cat">
					<button
						class="cat-toggle"
						aria-expanded={!closed}
						onclick={() => app.toggleCategory(cat.id)}
					>
						<span class="chev" class:closed><Icon name="chevron" size={12} /></span>
						{cat.name}
					</button>
					<button class="icon-btn small" aria-label="Create a channel in {cat.name}" onclick={() => openCreate(cat.id)}>
						<Icon name="plus" size={14} />
					</button>
				</div>
				{#each channelsOf(cat.id) as ch (ch.id)}
					<!-- Collapsed categories still show the open channel and unread ones. -->
					{#if !closed || page.params.channel === ch.id || app.unreadFor(ch.id).unread > 0}
						{@render channelLink(ch)}
					{/if}
				{/each}
			</section>
		{/each}
	</div>
</div>

<Dialog bind:open={inviteOpen} title="Invite people">
	<p class="muted">Share this link. Anyone who opens it can join {community?.name}.</p>
	<div class="row">
		<input class="input" readonly value={inviteLink} aria-label="Invite link" onfocus={(e) => e.currentTarget.select()} />
		<button class="btn primary" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
	</div>
</Dialog>

<Dialog bind:open={channelOpen} title="Create a channel">
	<form onsubmit={createChannel}>
		<div class="field">
			<label for="chan-name">Channel name</label>
			<!-- svelte-ignore a11y_autofocus -->
			<input id="chan-name" class="input" bind:value={newName} maxlength="40" autocomplete="off" autofocus />
		</div>
		{#if categories.length}
			<div class="field">
				<label for="chan-cat">Category</label>
				<select id="chan-cat" class="input" bind:value={newCategory}>
					{#each categories as c}
						<option value={c.id}>{c.name}</option>
					{/each}
				</select>
			</div>
		{/if}
		<button class="btn primary" disabled={!newName.trim()}>Create channel</button>
	</form>
</Dialog>

<style>
	.banner {
		width: 100%;
		max-height: 120px;
		object-fit: cover;
		flex: none;
	}
	.sidebar {
		display: flex;
		flex-direction: column;
		min-height: 0;
		flex: 1;
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.15rem;
		height: 52px;
		padding: 0 0.6rem 0 1rem;
		border-bottom: 1px solid var(--border);
		flex: none;
	}
	h2 {
		flex: 1;
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 1rem;
	}
	.list {
		flex: 1;
		overflow-y: auto;
		padding: 0.5rem 0.5rem 1rem;
	}
	.cat {
		display: flex;
		align-items: center;
		margin-top: 0.9rem;
	}
	.cat-toggle {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.15rem 0.3rem;
		border: 0;
		border-radius: 4px;
		background: none;
		color: var(--text-muted);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		text-align: left;
	}
	.cat-toggle:hover {
		color: var(--text);
	}
	.chev {
		display: inline-flex;
		transition: transform 0.15s;
	}
	.chev.closed {
		transform: rotate(-90deg);
	}
	.icon-btn.small {
		width: 1.5rem;
		height: 1.5rem;
		opacity: 0;
	}
	.cat:hover .icon-btn.small,
	.icon-btn.small:focus-visible {
		opacity: 1;
	}
	.chan {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin: 1px 0;
		padding: 0.35rem 0.5rem;
		border-radius: 6px;
		color: var(--text-faint);
		text-decoration: none;
	}
	.chan:hover {
		background: var(--bg-hover);
		color: var(--text-muted);
	}
	.chan.unread {
		color: var(--text);
		font-weight: 600;
	}
	.chan.active {
		background: var(--accent-soft);
		color: var(--text);
	}
	.name {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
	.muted {
		margin-top: 0;
		color: var(--text-muted);
	}
	.row {
		display: flex;
		gap: 0.5rem;
	}
</style>
