<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import { channelPath } from '../logic/routes';
	import { NO_CATEGORY, dropAt, type DragItem, type DragRow, type DropAt, type Half } from '../logic/chanlayout';
	import { AVAILABLE_TABS, modTabs } from '../logic/moderation';
	import Icon from './Icon.svelte';
	import Dialog from './Dialog.svelte';

	let { communityId, onnavigate }: { communityId: string; onnavigate?: () => void } = $props();
	const app = useApp();
	const manage = app.manage;

	const community = $derived(app.community(communityId));
	const struct = $derived(app.structure[communityId]);
	const perms = $derived(app.permsOf(communityId));
	/** The community's banner above the channel list, once loaded. */
	const bannerUrl = $derived(app.pictureUrl({ community: communityId, kind: 'banner' }));
	const groups = $derived(manage.groups(communityId));
	const loose = $derived(groups.find((g) => g.id === NO_CATEGORY)?.channels ?? []);
	const categories = $derived(groups.filter((g) => g.id !== NO_CATEGORY));

	// The open channel was deleted (here or by someone else): go to the first one that is left.
	$effect(() => {
		const open = page.params.channel;
		if (!open || page.params.community !== communityId || !struct?.channels.length) return;
		if (struct.channels.some((c) => c.id === open)) return;
		const first = groups.flatMap((g) => g.channels)[0];
		if (first) void goto(channelPath(communityId, first.id), { replaceState: true });
	});

	let inviteOpen = $state(false);
	let inviteLink = $state('');
	let copied = $state(false);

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

	// --- drag and drop (HTML5; the desktop uses the pointer, `chanlayout.rs`) ---------------
	let dragging = $state<DragItem | null>(null);
	let at = $state<DropAt | null>(null);

	function dragStart(e: DragEvent, item: DragItem) {
		if (!perms.manageChannels) return;
		dragging = item;
		e.dataTransfer?.setData('text/plain', 'channel' in item ? item.channel : item.category);
		if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
	}
	function dragOver(e: DragEvent, row: DragRow) {
		if (!dragging) return;
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const half: Half = e.clientY < box.top + box.height / 2 ? 'upper' : 'lower';
		const next = dropAt(groups, dragging, row, half);
		if (!next) return;
		e.preventDefault();
		at = next;
	}
	async function drop(e: DragEvent) {
		e.preventDefault();
		const item = dragging;
		const target = at;
		dragging = at = null;
		if (!item || !target) return;
		if ('channel' in item) await manage.dropChannel(communityId, item.channel, target);
		else await manage.dropCategory(communityId, item.category, target);
	}
	const endDrag = () => (dragging = at = null);
	const lineBefore = (id: string) => !!at && 'channel' in at && at.channel === id && at.half === 'upper';
	const lineAfter = (id: string) => !!at && 'channel' in at && at.channel === id && at.half === 'lower';
	const lineTop = (cat: string) => !!at && 'top' in at && at.top === cat;
	const catBefore = (cat: string) => !!at && 'category' in at && at.category === cat && at.half === 'upper';
	const catAfter = (cat: string) => !!at && 'category' in at && at.category === cat && at.half === 'lower';

	function menuOf(kind: 'channel' | 'category', id: string, e: Event) {
		if (!perms.manageChannels) return;
		e.preventDefault();
		e.stopPropagation();
		manage.menu = manage.menu?.id === id ? null : { kind, id };
	}
</script>

<svelte:window onclick={() => (manage.menu = null)} onkeydown={(e) => e.key === 'Escape' && (manage.menu = null)} />

{#snippet channelMenu(ch: { id: string; name: string }, catId: string)}
	<div class="menu" role="menu" aria-label="Channel {ch.name}">
		<button role="menuitem" onclick={() => manage.moveChannel(communityId, ch.id, 'up')}>Move up</button>
		<button role="menuitem" onclick={() => manage.moveChannel(communityId, ch.id, 'down')}>Move down</button>
		{#if catId !== NO_CATEGORY}
			<button role="menuitem" onclick={() => manage.moveChannelTo(communityId, ch.id, NO_CATEGORY)}>Move out of its category</button>
		{/if}
		{#each categories.filter((c) => c.id !== catId) as other (other.id)}
			<button role="menuitem" onclick={() => manage.moveChannelTo(communityId, ch.id, other.id)}>Move to {other.name}</button>
		{/each}
		<button role="menuitem" onclick={() => manage.openRename(communityId, ch.id, ch.name, false)}>Rename...</button>
		{#if perms.manageRoles}
			<button role="menuitem" onclick={() => manage.openChanPerms(communityId, ch.id, ch.name, false)}>Permissions...</button>
		{/if}
		<button role="menuitem" onclick={() => manage.askDeleteChannel(communityId, ch.id)}>Delete channel...</button>
	</div>
{/snippet}

{#snippet channelLink(ch: { id: string; name: string }, catId: string)}
	{@const u = app.unreadFor(ch.id)}
	{@const active = page.params.channel === ch.id}
	<div
		class="row"
		class:line-before={lineBefore(ch.id)}
		class:line-after={lineAfter(ch.id)}
		role="presentation"
		draggable={perms.manageChannels}
		ondragstart={(e) => dragStart(e, { channel: ch.id })}
		ondragover={(e) => dragOver(e, { channel: ch.id, in: catId })}
		ondrop={drop}
		ondragend={endDrag}
		oncontextmenu={(e) => menuOf('channel', ch.id, e)}
	>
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
		{#if perms.manageChannels}
			<button class="icon-btn small more" aria-label="Menu of {ch.name}" aria-haspopup="menu" onclick={(e) => menuOf('channel', ch.id, e)}>…</button>
		{/if}
	</div>
	{#if manage.menu?.kind === 'channel' && manage.menu.id === ch.id}
		{@render channelMenu(ch, catId)}
	{/if}
{/snippet}

<div class="sidebar">
	{#if bannerUrl}
		<img class="banner" src={bannerUrl} alt="" />
	{/if}
	<header>
		<h2>{community?.name ?? '…'}</h2>
		<button class="icon-btn" aria-label="Community settings" title="Community settings" onclick={() => manage.openSettings(communityId)}>
			<Icon name="settings" />
		</button>
		{#if perms.createInvite}
			<button class="icon-btn" aria-label="Invite people" title="Invite people" onclick={openInvite}>
				<Icon name="link" />
			</button>
		{/if}
		<!-- The desktop shows it with `anyPerms`; here only while there is a tab built for the user. -->
		{#if modTabs(perms, AVAILABLE_TABS).length}
			<button class="icon-btn" aria-label="Moderate" title="Moderate" onclick={() => manage.openModerate(communityId)}>
				<Icon name="alert" />
			</button>
		{/if}
		{#if app.canManageExpressions(communityId)}
			<button class="icon-btn" aria-label="Emoji and stickers" title="Emoji and stickers" onclick={() => (app.expressionsOpen = communityId)}>
				<Icon name="smile" />
			</button>
		{/if}
		{#if perms.manageChannels}
			<button class="icon-btn" aria-label="Create a channel" title="Create a channel" onclick={() => manage.openNewChannel(communityId, null)}>
				<Icon name="plus" />
			</button>
		{/if}
	</header>
	<div class="list" role="group" aria-label="Channels">
		{#each loose as ch (ch.id)}
			{@render channelLink(ch, NO_CATEGORY)}
		{/each}
		{#each categories as cat (cat.id)}
			{@const closed = app.collapsed[cat.id]}
			<section class:cat-before={catBefore(cat.id)} class:cat-after={catAfter(cat.id)}>
				<div
					class="cat"
					class:line-after={lineTop(cat.id)}
					role="presentation"
					draggable={perms.manageChannels}
					ondragstart={(e) => dragStart(e, { category: cat.id })}
					ondragover={(e) => dragOver(e, { header: cat.id })}
					ondrop={drop}
					ondragend={endDrag}
					oncontextmenu={(e) => menuOf('category', cat.id, e)}
				>
					<button class="cat-toggle" aria-expanded={!closed} onclick={() => app.toggleCategory(cat.id)}>
						<span class="chev" class:closed><Icon name="chevron" size={12} /></span>
						{cat.name}
					</button>
					{#if perms.manageChannels}
						<button class="icon-btn small" aria-label="Menu of category {cat.name}" aria-haspopup="menu" onclick={(e) => menuOf('category', cat.id, e)}>…</button>
						<button class="icon-btn small" aria-label="Create a channel in {cat.name}" onclick={() => manage.openNewChannel(communityId, cat.id)}>
							<Icon name="plus" size={14} />
						</button>
					{/if}
				</div>
				{#if manage.menu?.kind === 'category' && manage.menu.id === cat.id}
					<div class="menu" role="menu" aria-label="Category {cat.name}">
						<button role="menuitem" onclick={() => manage.moveCategory(communityId, cat.id, 'up')}>Move up</button>
						<button role="menuitem" onclick={() => manage.moveCategory(communityId, cat.id, 'down')}>Move down</button>
						<button role="menuitem" onclick={() => manage.openRename(communityId, cat.id, cat.name, true)}>Rename...</button>
						{#if perms.manageRoles}
							<button role="menuitem" onclick={() => manage.openChanPerms(communityId, cat.id, cat.name, true)}>Permissions...</button>
						{/if}
						<button role="menuitem" onclick={() => manage.askDeleteChannel(communityId, cat.id)}>Delete category...</button>
					</div>
				{/if}
				{#each cat.channels as ch (ch.id)}
					<!-- Collapsed categories still show the open channel and unread ones. -->
					{#if !closed || page.params.channel === ch.id || app.unreadFor(ch.id).unread > 0}
						{@render channelLink(ch, cat.id)}
					{/if}
				{/each}
			</section>
		{/each}
		{#if perms.manageChannels}
			<button class="new-cat" onclick={() => manage.openNewCategory(communityId)}>+ New category</button>
		{/if}
	</div>
</div>

<Dialog bind:open={inviteOpen} title="Invite people">
	<p class="muted">Share this link. Anyone who opens it can join {community?.name}.</p>
	<div class="row-inline">
		<input class="input" readonly value={inviteLink} aria-label="Invite link" onfocus={(e) => e.currentTarget.select()} />
		<button class="btn primary" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
	</div>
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
	.row-inline {
		display: flex;
		gap: 0.5rem;
	}
	.row {
		display: flex;
		align-items: center;
		position: relative;
	}
	.row .chan {
		flex: 1;
		min-width: 0;
	}
	.more {
		opacity: 0;
	}
	.row:hover .more,
	.more:focus-visible {
		opacity: 1;
	}
	.line-before {
		box-shadow: 0 -2px 0 var(--accent);
	}
	.line-after {
		box-shadow: 0 2px 0 var(--accent);
	}
	.cat-before {
		box-shadow: 0 -2px 0 var(--accent);
	}
	.cat-after {
		box-shadow: 0 2px 0 var(--accent);
	}
	.menu {
		display: flex;
		flex-direction: column;
		margin: 2px 0 4px 1.2rem;
		padding: 0.25rem;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg-raised);
	}
	.menu button {
		padding: 0.35rem 0.6rem;
		border: 0;
		border-radius: 5px;
		background: none;
		color: var(--text);
		text-align: left;
	}
	.menu button:hover {
		background: var(--bg-hover);
	}
	.new-cat {
		margin-top: 0.6rem;
		padding: 0.3rem 0.4rem;
		border: 0;
		background: none;
		color: var(--text-faint);
		font-size: 0.8rem;
	}
	.new-cat:hover {
		color: var(--text);
	}
</style>
