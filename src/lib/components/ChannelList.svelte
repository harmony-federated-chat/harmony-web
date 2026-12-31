<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { menuPoint, popMenu, type Point } from '../logic/pop-menu';
	import Avatar from './Avatar.svelte';
	import { counted } from '../logic/text';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import { channelPath } from '../logic/routes';
	import { NO_CATEGORY, dropAt, type DragItem, type DragRow, type DropAt, type Half } from '../logic/chanlayout';
	import { communityMenu, type CommunityAction } from '../logic/moderation';
	import Icon from './Icon.svelte';
	import Dialog from './Dialog.svelte';

	let { communityId, onnavigate, onthreads }: { communityId: string; onnavigate?: () => void; onthreads?: () => void } = $props();
	const app = useApp();
	/** A voice channel opens its own view, and joins the call. */
	function openVoice(id: string) {
		void goto(channelPath(communityId, id));
		onnavigate?.();
		void app.voice.join(id);
	}
	/** A voice row is no <button> (Firefox may not start a drag from one): its keys are ours. */
	function voiceKey(e: KeyboardEvent, id: string) {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		if (!e.repeat && !app.voice.unsupportedReason) openVoice(id);
	}
	const manage = app.manage;

	const community = $derived(app.community(communityId));
	const struct = $derived(app.structure[communityId]);
	const perms = $derived(app.permsOf(communityId));
	/** The community's banner above the channel list, once loaded. */
	const bannerUrl = $derived(app.pictureUrl({ community: communityId, kind: 'banner' }));
	const groups = $derived(manage.groups(communityId));
	const loose = $derived(groups.find((g) => g.id === NO_CATEGORY)?.channels ?? []);
	const categories = $derived(groups.filter((g) => g.id !== NO_CATEGORY));
	const pinnedChannels = $derived(app.prefs.pinnedChannels(communityId));

	// The open channel was deleted (here or by someone else): go to the first one that is left.
	$effect(() => {
		const open = page.params.channel;
		if (!open || page.params.community !== communityId || !struct?.channels.length) return;
		if (struct.channels.some((c) => c.id === open) || struct.voice?.some((c) => c.id === open)) return;
		const first = groups.flatMap((g) => g.channels)[0];
		if (first) void goto(channelPath(communityId, first.id), { replaceState: true });
	});

	let inviteOpen = $state(false);
	let inviteLink = $state('');
	let copied = $state(false);

	async function openInvite() {
		const code = await app.backend.createInvite(communityId);
		inviteLink = app.backend.inviteLink(communityId, code);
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

	// --- the menu under the community's name --------------------------------
	const ACTION_LABELS: Record<CommunityAction, string> = {
		invite: 'Invite people',
		channel: 'Create a channel',
		moderation: 'Moderation',
		settings: 'Community settings',
		leave: 'Leave community'
	};
	let nameButton = $state<HTMLButtonElement>();
	const menuOpen = $derived(manage.menu?.kind === 'community' && manage.menu.id === communityId);

	function toggleCommunityMenu(e: Event) {
		e.stopPropagation();
		manage.menu = menuOpen ? null : { kind: 'community', id: communityId };
	}
	const focusFirst = (menu: HTMLElement) => menu.querySelector('button')?.focus();

	function menuKeys(e: KeyboardEvent) {
		const items = [...(e.currentTarget as HTMLElement).querySelectorAll('button')];
		const at = items.indexOf(document.activeElement as HTMLButtonElement);
		if (e.key === 'ArrowDown') items[(at + 1) % items.length]?.focus();
		else if (e.key === 'ArrowUp') items[(at + items.length - 1) % items.length]?.focus();
		else if (e.key === 'Home') items[0]?.focus();
		else if (e.key === 'End') items.at(-1)?.focus();
		else if (e.key === 'Escape' || e.key === 'Tab') {
			// Tab goes on from the name, where the menu came from.
			manage.menu = null;
			nameButton?.focus();
			if (e.key === 'Tab') return;
		} else return;
		e.preventDefault();
		e.stopPropagation();
	}

	function runAction(action: CommunityAction) {
		manage.menu = null;
		// A dialog gives the focus back to where it was opened from: the name, not the menu.
		nameButton?.focus();
		if (action === 'invite') void openInvite();
		else if (action === 'channel') manage.openNewChannel(communityId, null);
		else if (action === 'moderation') void manage.openModerate(communityId);
		else if (action === 'settings') manage.openSettings(communityId);
		else app.leaveAsk = communityId;
	}

	// --- drag and drop (HTML5; the desktop uses the pointer, `chanlayout.rs`) ---------------
	let dragging = $state<DragItem | null>(null);
	let at = $state<DropAt | null>(null);

	function dragStart(e: DragEvent, item: DragItem) {
		if (!perms.manageChannels) return;
		dragging = item;
		e.dataTransfer?.setData('text/plain', Object.values(item)[0]);
		if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
	}
	function dragOver(e: DragEvent, row: DragRow) {
		if (!dragging) return;
		// A voice channel's people lie under its row and count as its lower half.
		const el = e.currentTarget as HTMLElement;
		const box = (el.querySelector(':scope > .row') ?? el).getBoundingClientRect();
		const half: Half = e.clientY < box.top + box.height / 2 ? 'upper' : 'lower';
		const next = dropAt(groups, dragging, row, half);
		// Over the other list there is nowhere to land, so no line stays behind.
		if (!next) {
			if ('voice' in dragging || 'voice' in row) at = null;
			return;
		}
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
		else if ('voice' in item) await manage.dropVoice(communityId, item.voice, target);
		else await manage.dropCategory(communityId, item.category, target);
	}
	const endDrag = () => (dragging = at = null);
	const lineBefore = (id: string) => !!at && 'channel' in at && at.channel === id && at.half === 'upper';
	const lineAfter = (id: string) => !!at && 'channel' in at && at.channel === id && at.half === 'lower';
	const lineTop = (cat: string) => !!at && 'top' in at && at.top === cat;
	const catBefore = (cat: string) => !!at && 'category' in at && at.category === cat && at.half === 'upper';
	const catAfter = (cat: string) => !!at && 'category' in at && at.category === cat && at.half === 'lower';

	let menuAt = $state.raw<Point>({ x: 0, y: 0 });
	const closeMenu = () => (manage.menu = null);
	/** Escape from outside the menu too: the focus leaves it when the window changes its width. */
	function escapeMenu(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		const community = menuOpen;
		manage.menu = null;
		if (community) nameButton?.focus();
	}

	function menuOf(kind: 'channel' | 'category' | 'pinned', id: string, e: Event) {
		// Notifications and pinning are the user's own; the rest needs manage channels.
		if (kind === 'category' && !perms.manageChannels) return;
		e.preventDefault();
		e.stopPropagation();
		menuAt = menuPoint(e);
		// A press on the button closes it again; a right click opens it anew at the pointer.
		const same = manage.menu?.id === id && manage.menu.kind === kind;
		manage.menu = null;
		if (!same || e.type === 'contextmenu') void tick().then(() => (manage.menu = { kind, id }));
	}
</script>

<svelte:window onclick={() => (manage.menu = null)} onkeydown={escapeMenu} />

{#snippet channelMenu(ch: { id: string; name: string }, catId: string, pinned: boolean)}
	<div class="menu over" role="menu" aria-label="Channel {ch.name}" use:popMenu={{ at: menuAt, close: closeMenu }}>
		<button role="menuitem" onclick={() => app.prefs.openNotifications('channel', ch.id)}>Notifications...</button>
		{#if pinned}
			<button role="menuitem" onclick={() => app.prefs.movePinned(communityId, ch.id, 'up')}>Move up</button>
			<button role="menuitem" onclick={() => app.prefs.movePinned(communityId, ch.id, 'down')}>Move down</button>
			<button role="menuitem" onclick={() => app.prefs.unpinChannel(communityId, ch.id)}>Unpin</button>
		{:else if app.prefs.isPinnedChannel(communityId, ch.id)}
			<button role="menuitem" onclick={() => app.prefs.unpinChannel(communityId, ch.id)}>Unpin</button>
		{:else}
			<button role="menuitem" onclick={() => app.prefs.pinChannel(communityId, ch.id)}>Pin to top</button>
		{/if}
		{#if perms.manageChannels && !pinned}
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
		{/if}
	</div>
{/snippet}

{#snippet channelLink(ch: { id: string; name: string; private?: boolean }, catId: string, pinned: boolean = false)}
	{@const u = app.unreadFor(ch.id)}
	{@const active = page.params.channel === ch.id}
	<div
		class="row"
		class:line-before={!pinned && lineBefore(ch.id)}
		class:line-after={!pinned && lineAfter(ch.id)}
		role="presentation"
		draggable={perms.manageChannels && !pinned}
		ondragstart={(e) => dragStart(e, { channel: ch.id })}
		ondragover={(e) => dragOver(e, { channel: ch.id, in: catId })}
		ondrop={drop}
		ondragend={endDrag}
		oncontextmenu={(e) => menuOf(pinned ? 'pinned' : 'channel', ch.id, e)}
	>
		<a
			class="chan"
			class:active
			class:unread={u.unread > 0 && !active}
			class:muted={app.prefs.isMuted(ch.id)}
			href={channelPath(communityId, ch.id)}
			aria-current={active ? 'page' : undefined}
			aria-label="{ch.name}{ch.private ? ', private channel' : ''}{u.unread ? `, ${u.unread} unread${u.mentions ? `, ${counted(u.mentions, 'mention')}` : ''}` : ''}"
			onclick={(e) => (app.lanes.sidebarClick(e, { community: communityId, channel: ch.id }) ? undefined : onnavigate?.())}
			onauxclick={(e) => app.lanes.sidebarClick(e, { community: communityId, channel: ch.id })}
		>
			<Icon name="hash" size={16} />
			<span class="name">{ch.name}</span>
			{#if ch.private}{@render privateMark()}{/if}
			{#if u.mentions > 0}
				<span class="badge">{u.mentions}</span>
			{/if}
		</a>
		<button class="icon-btn small more" aria-label="Menu of {ch.name}" aria-haspopup="menu" onclick={(e) => menuOf(pinned ? 'pinned' : 'channel', ch.id, e)}>…</button>
	</div>
	{#if manage.menu?.kind === (pinned ? 'pinned' : 'channel') && manage.menu.id === ch.id}
		{@render channelMenu(ch, catId, pinned)}
	{/if}
{/snippet}

{#snippet privateMark()}
	<span class="private" title="Private channel"><Icon name="lock" size={14} /></span>
{/snippet}

<div class="sidebar">
	{#if bannerUrl}
		<img class="banner" src={bannerUrl} alt="" />
	{/if}
	<header>
		<h2>
			<button
				bind:this={nameButton}
				class="community-name"
				aria-haspopup="menu"
				aria-expanded={menuOpen}
				onclick={toggleCommunityMenu}
			>
				<span class="name">{community?.name ?? '…'}</span>
				<Icon name="chevron" size={14} />
			</button>
		</h2>
		{#if perms.createInvite}
			<button class="icon-btn" aria-label="Invite people" title="Invite people" onclick={openInvite}>
				<Icon name="link" />
			</button>
		{/if}
		{#if menuOpen}
			<div class="menu community-menu" role="menu" tabindex="-1" aria-label="Community {community?.name ?? ''}" use:focusFirst onkeydown={menuKeys}>
				{#each communityMenu(perms) as action (action)}
					<button role="menuitem" class:danger={action === 'leave'} onclick={() => runAction(action)}>{ACTION_LABELS[action]}</button>
				{/each}
			</div>
		{/if}
	</header>
	<div class="list" role="group" aria-label="Channels">
		{#if app.unavailable(communityId)}
			<p class="muted failed" role="status">{app.unreachableNote(communityId)}</p>
		{:else if app.loadFailed[communityId]}
			<p class="muted failed" role="alert">
				Parts of this community could not be loaded. They are tried again by themselves.
			</p>
		{/if}
		<!-- A phone only: the threads of all its channels. -->
		{#if onthreads}
			<button class="threads-row" onclick={onthreads}><Icon name="thread" size={16} /> Threads</button>
		{/if}
		<!-- The user's pinned channels, in their order; they stay in their category too. -->
		{#if pinnedChannels.length > 0}
			<div class="pinned-head">Pinned</div>
			{#each pinnedChannels as ch (ch.id)}
				{@render channelLink(ch, NO_CATEGORY, true)}
			{/each}
		{/if}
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
					<div class="menu over" role="menu" aria-label="Category {cat.name}" use:popMenu={{ at: menuAt, close: closeMenu }}>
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
		{#if app.voice.supported && struct?.voice?.length}
			<section class="voice-chans" aria-label="Voice channels">
				<div class="cat"><span class="cat-label">Voice channels</span></div>
				{#if app.voice.unsupportedReason}<p class="note" role="note">{app.voice.unsupportedReason}</p>{/if}
				{#each struct.voice as vc (vc.id)}
					{@const members = app.voice.membersIn(vc.id)}
					<div
						class="voice-chan"
						class:line-before={lineBefore(vc.id)}
						class:line-after={lineAfter(vc.id)}
						role="presentation"
						ondragover={(e) => dragOver(e, { voice: vc.id })}
						ondrop={drop}
					>
						<div
							class="row"
							role="presentation"
							draggable={perms.manageChannels}
							ondragstart={(e) => dragStart(e, { voice: vc.id })}
							ondragend={endDrag}
							oncontextmenu={(e) => perms.manageChannels && menuOf('channel', vc.id, e)}
						>
							<div
								class="chan voice"
								class:active={app.voice.current?.channel === vc.id}
								role="button"
								tabindex={app.voice.unsupportedReason ? -1 : 0}
								aria-label="Join voice channel {vc.name}{vc.private ? ', private channel' : ''}"
								aria-disabled={!!app.voice.unsupportedReason}
								onclick={() => !app.voice.unsupportedReason && openVoice(vc.id)}
								onkeydown={(e) => voiceKey(e, vc.id)}
							>
								<Icon name="speaker" size={16} />
								<span class="name">{vc.name}</span>
								{#if vc.private}{@render privateMark()}{/if}
							</div>
							{#if perms.manageChannels}
								<button class="icon-btn small more" aria-label="Menu of {vc.name}" aria-haspopup="menu" onclick={(e) => menuOf('channel', vc.id, e)}>…</button>
							{/if}
						</div>
						{#if manage.menu?.kind === 'channel' && manage.menu.id === vc.id}
							<div class="menu over" role="menu" aria-label="Voice channel {vc.name}" use:popMenu={{ at: menuAt, close: closeMenu }}>
								<button role="menuitem" onclick={() => manage.openRename(communityId, vc.id, vc.name, false)}>Rename...</button>
								{#if perms.manageRoles}
									<button role="menuitem" onclick={() => manage.openChanPerms(communityId, vc.id, vc.name, false)}>Permissions...</button>
								{/if}
								<button role="menuitem" onclick={() => manage.askDeleteChannel(communityId, vc.id)}>Delete channel...</button>
							</div>
						{/if}
						{#if members.length > 0}
							<ul class="members" aria-label="{vc.name} participants">
								{#each members as m (m.connectionId)}
									{@const shown = app.shownIn(communityId, m.fid)}
									<li data-testid="voice-member" data-speaking={m.speaking} data-muted={m.muted} data-deafened={m.deafened} data-camera={m.camera} oncontextmenu={(e) => { e.preventDefault(); manage.openUserMenu(m.fid, communityId, e.clientX, e.clientY); }}>
										<span class="face" class:speaking={m.speaking}><Avatar id={shown.seed} name={shown.name} size={20} picture={shown.picture} /></span>
										<span class="name">{shown.name}</span>
										{#if m.unverified}<span class="unverified" title="Their media failed the source check (the server may have swapped streams): not verified" aria-label="not verified">not verified</span>{/if}
										{#if m.deafened}<Icon name="headphonesOff" size={13} />{:else if m.muted}<Icon name="micOff" size={13} />{/if}
										{#if m.camera}<Icon name="video" size={13} />{/if}
										{#if m.screen}<Icon name="screen" size={13} />{/if}
									</li>
								{/each}
							</ul>
						{/if}
					</div>
				{/each}
			</section>
		{/if}
		{#if perms.manageChannels}
			<button class="new-cat" onclick={() => manage.openNewCategory(communityId)}>+ New category</button>
		{/if}
	</div>
</div>

<Dialog pop bind:open={inviteOpen} title="Invite people">
	<p class="muted">Share this link. Anyone who opens it can join {community?.name}.</p>
	<div class="row-inline">
		<input class="input" readonly value={inviteLink} aria-label="Invite link" onfocus={(e) => e.currentTarget.select()} />
		<button class="btn primary" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
	</div>
</Dialog>

<style>
	.failed {
		margin: 8px 10px;
	}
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
		position: relative;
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
		min-width: 0;
		margin: 0;
		font-size: 1rem;
	}
	.community-name {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		max-width: 100%;
		margin-left: -0.4rem;
		padding: 0.3rem 0.4rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
	}
	.community-name:hover,
	.community-name[aria-expanded='true'] {
		background: var(--bg-hover);
	}
	.community-name > :global(svg) {
		flex: none;
	}
	.community-menu {
		position: absolute;
		top: calc(100% - 4px);
		left: 0.6rem;
		right: 0.6rem;
		z-index: 30;
		margin: 0;
		box-shadow: var(--shadow);
	}
	.menu button.danger {
		color: var(--danger);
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
		border-radius: var(--h-radius-xs);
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
		border-radius: var(--h-radius-sm);
		color: var(--text-faint);
		text-decoration: none;
	}
	.chan:hover {
		background: var(--bg-hover);
		color: var(--text-muted);
	}
	.chan.muted {
		opacity: 0.55;
	}
	.pinned-head {
		padding: 0.6rem 0.5rem 0.2rem;
		color: var(--text-faint);
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	.chan.unread {
		color: var(--text);
		font-weight: 600;
	}
	.chan.active {
		background: var(--accent-soft);
		color: var(--text);
	}
	.private {
		display: flex;
		flex: none;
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
		background: var(--cta);
		color: var(--cta-text);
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
	/* The menu button lies in the row, not beside it: the row keeps its place for it. */
	.row:has(.more) .chan {
		padding-right: 2.1rem;
	}
	.more {
		position: absolute;
		top: 50%;
		right: 0.3rem;
		transform: translateY(-50%);
		opacity: 0;
	}
	.row:hover .chan:not(.active) {
		background: var(--bg-hover);
	}
	.row:hover .more,
	.more:focus-visible {
		opacity: 1;
	}
	/* A finger needs more room. */
	.threads-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		width: 100%;
		min-height: 44px;
		padding: 0 0.5rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.threads-row:hover {
		background: var(--bg-hover);
		color: var(--text);
	}
	@media (max-width: 760px) {
		.row:has(.more) .chan {
			padding-right: 2.8rem;
		}
		.icon-btn.small.more {
			right: 0;
			width: 2.75rem;
			height: calc(100% - 2px);
		}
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
		border-radius: var(--h-radius-md);
		background: var(--bg-raised);
	}
	.menu.over {
		position: fixed;
		inset: auto;
		min-width: 12rem;
		max-height: calc(100vh - 16px);
		margin: 0;
		overflow-y: auto;
		color: var(--text);
		box-shadow: var(--shadow);
	}
	.menu.over:not(:popover-open) {
		display: none;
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
	.cat-label {
		padding: 0.15rem 0.3rem;
		color: var(--text-muted);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	/* As specific as the button it was: no background of .chan's own states. */
	div.chan.voice {
		background: none;
		cursor: pointer;
		user-select: none;
	}
	div.chan.voice[aria-disabled='true'] {
		cursor: default;
	}
	.note {
		margin: 0.2rem 0.3rem;
		color: var(--text-faint);
		font-size: 0.78rem;
	}
	.members {
		margin: 0 0 0.3rem;
		padding: 0 0 0 1.6rem;
		list-style: none;
	}
	.members li {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.15rem 0.3rem;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.face {
		display: flex;
		flex: none;
		border-radius: 50%;
		box-shadow: 0 0 0 2px transparent;
	}
	.unverified {
		color: var(--danger);
		font-size: 0.7rem;
		font-weight: 600;
	}
	.face.speaking {
		box-shadow: 0 0 0 2px var(--success);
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
