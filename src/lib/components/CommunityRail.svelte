<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import { communityEntry, dmPath } from '../logic/routes';
	import { hueFor, initials } from '../logic/members';
	import Icon from './Icon.svelte';
	import { FOLDER_COLORS, MAX_FOLDERS } from '../logic/rail.svelte';
	import type { Community, Folder, RailItem } from '../backend/types';

	let { onnavigate }: { onnavigate?: () => void } = $props();
	const app = useApp();

	const prefs = app.prefs;
	const community = (id: string): Community | undefined => app.communities.find((c) => c.id === id);
	const folderTitle = (f: Folder) => f.name ?? 'Folder';
	function folderUnread(f: Folder) {
		let unread = 0;
		let mentions = 0;
		for (const id of f.communities) {
			const u = app.communityUnread(id);
			unread += u.unread;
			mentions += u.mentions;
		}
		return { unread, mentions };
	}

	// Dragging (desktop `RailPress`/`RailRelease`): a community onto another makes a folder, onto a
	// folder puts it in, a folder onto anything moves it; the empty space takes a community out.
	let dragged = $state.raw<RailItem | null>(null);
	let over = $state.raw<string | null>(null);
	const keyOf = (i: RailItem) => ('community' in i ? 'c' + i.community : 'f' + i.folder);
	function dnd(item: RailItem) {
		return {
			draggable: true,
			ondragstart: (e: DragEvent) => {
				dragged = item;
				prefs.railMenu = null;
				e.dataTransfer?.setData('text/plain', keyOf(item));
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
			},
			ondragend: () => {
				dragged = null;
				over = null;
			},
			ondragover: (e: DragEvent) => {
				if (!dragged || keyOf(dragged) === keyOf(item)) return;
				e.preventDefault();
				over = keyOf(item);
			},
			ondragleave: () => {
				if (over === keyOf(item)) over = null;
			},
			ondrop: (e: DragEvent) => {
				e.preventDefault();
				e.stopPropagation();
				const from = dragged;
				dragged = null;
				over = null;
				if (from) void prefs.dropOnRail(from, item);
			},
			oncontextmenu: (e: MouseEvent) => {
				e.preventDefault();
				prefs.openRailMenu(item, e.clientY);
			}
		};
	}
	function dropEnd(e: DragEvent) {
		e.preventDefault();
		const from = dragged;
		dragged = null;
		over = null;
		if (from) void prefs.dropAtRailEnd(from);
	}
	function pick(item: RailItem) {
		const id = prefs.clickRail(item);
		if (id) go(id);
	}
	function onkey(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		if (prefs.railMenu) prefs.railMenu = null;
		else prefs.rail.close();
	}
	const menuFolders = $derived(prefs.rail.entries.flatMap((e) => ('folder' in e ? [e.folder] : [])));

	const inDm = $derived(page.url.pathname.startsWith('/channels/@me'));
	const activeCommunity = $derived(inDm ? undefined : page.params.community);

	function go(communityId: string) {
		void goto(communityEntry(communityId, app.structure[communityId]));
		onnavigate?.();
	}
</script>

<nav class="rail" aria-label="Communities">
	<a
		class="item home"
		class:active={inDm}
		href={dmPath()}
		aria-label={app.requestWaiting ? 'Direct messages, a message request waits' : 'Direct messages'}
		aria-current={inDm ? 'page' : undefined}
		onclick={() => onnavigate?.()}
	>
		<Icon name="chat" size={22} />
		{#if app.dmUnread().unread > 0}
			<span class="badge" aria-label="{app.dmUnread().unread} unread">{app.dmUnread().unread}</span>
		{/if}
		{#if app.requestWaiting}
			<span class="waiting" aria-hidden="true"></span>
		{/if}
	</a>
	<hr />
	{#each prefs.rail.entries as e ('folder' in e ? 'f' + e.folder.id : 'c' + e.community)}
		{#if 'community' in e}
			{@const c = community(e.community)}
			{#if c}{@render tile(c)}{/if}
		{:else}
			{@const f = e.folder}
			{@const u = folderUnread(f)}
			{@const open = prefs.rail.openFolder()?.id === f.id}
			<div class="slot" role="presentation" {...dnd({ folder: f.id })}>
				<button
					class="item folder"
					class:open
					style:--folder={f.color ?? undefined}
					aria-label="{f.name ? `Folder ${f.name}` : 'Folder'}{u.unread ? `, ${u.unread} unread` : ''}"
					aria-expanded={open}
					title={folderTitle(f)}
					onclick={() => prefs.clickRail({ folder: f.id })}
				>
					<Icon name="folder" size={22} />
					{#if !open && u.mentions > 0}
						<span class="badge">{u.mentions}</span>
					{:else if !open && u.unread > 0}
						<span class="pip" aria-hidden="true"></span>
					{/if}
				</button>
			</div>
			{#if open}
				<div class="members" role="group" aria-label="In {folderTitle(f)}">
					{#each f.communities as id (id)}
						{@const c = community(id)}
						{#if c}{@render tile(c)}{/if}
					{/each}
				</div>
			{/if}
		{/if}
	{/each}
	<!-- Empty space below the items: dropping a community here takes it out of its folder. -->
	<div class="end" role="presentation" ondragover={(e) => dragged && e.preventDefault()} ondrop={dropEnd}></div>
	<button class="item add" aria-label="Create a community" title="Create a community" onclick={() => (app.railAsk = 'create')}>
		<Icon name="plus" size={22} />
	</button>
	<button class="item add" aria-label="Join with an invite" title="Join with an invite" onclick={() => (app.railAsk = 'join')}>
		<Icon name="users" size={20} />
	</button>
</nav>

{#snippet tile(c: Community)}
	{@const u = app.communityUnread(c.id)}
	{@const host = app.unavailable(c.id)}
	{@const note = host ? `The server ${host} is not answering` : ''}
	<div class="slot" class:over={over === 'c' + c.id} role="presentation" {...dnd({ community: c.id })}>
		<button
			class="item"
			class:active={activeCommunity === c.id}
			class:muted={prefs.isMuted(c.id)}
			class:unavailable={!!host}
			style:--hue={hueFor(c.id)}
			aria-label="{c.name}{u.unread ? `, ${u.unread} unread` : ''}{note ? `. ${note}` : ''}"
			aria-current={activeCommunity === c.id ? 'page' : undefined}
			title={note ? `${c.name}. ${note}` : c.name}
			onclick={() => pick({ community: c.id })}
		>
			{#if app.pictureUrl({ community: c.id, kind: 'icon' })}
				<img class="icon" src={app.pictureUrl({ community: c.id, kind: 'icon' })} alt="" draggable="false" />
			{:else}
				{initials(c.name)}
			{/if}
			{#if u.mentions > 0}
				<span class="badge">{u.mentions}</span>
			{:else if u.unread > 0}
				<span class="pip" aria-hidden="true"></span>
			{/if}
		</button>
	</div>
{/snippet}

<svelte:window onkeydown={onkey} />

{#if prefs.railMenu}
	{@const menu = prefs.railMenu}
	<div class="backdrop" role="presentation" onclick={() => (prefs.railMenu = null)} oncontextmenu={(e) => { e.preventDefault(); prefs.railMenu = null; }}></div>
	<div class="menu" role="menu" style:top="{Math.max(menu.y, 8)}px">
		{#if 'community' in menu.item}
			{@const c = menu.item.community}
			{@const current = prefs.rail.folderOf(c)}
			<button role="menuitem" onclick={() => prefs.openNotifications('community', c)}>Notifications...</button>
			<button role="menuitem" onclick={() => (void app.showAs({ kind: 'community', id: c }), (prefs.railMenu = null))}>Show as...</button>
			<button role="menuitem" class="danger" onclick={() => ((app.leaveAsk = c), (prefs.railMenu = null))}>Leave community</button>
			{#if prefs.rail.folderCount() < MAX_FOLDERS}
				<button role="menuitem" onclick={() => prefs.railAction({ newFolder: c })}>New folder</button>
			{/if}
			{#each menuFolders.filter((f) => f.id !== current?.id) as f (f.id)}
				<button role="menuitem" onclick={() => prefs.railAction({ addTo: c, folder: f.id })}>Add to {folderTitle(f)}</button>
			{/each}
			{#if current}
				<button role="menuitem" onclick={() => prefs.railAction({ removeFromFolder: c })}>Remove from folder</button>
			{/if}
		{:else}
			{@const f = menu.item.folder}
			<button role="menuitem" onclick={() => prefs.railAction({ rename: f })}>Rename...</button>
			<div class="swatches">
				{#each FOLDER_COLORS as color (color)}
					<button class="swatch" role="menuitem" aria-label="Colour {color}" style:background={color} onclick={() => prefs.railAction({ color: f, value: color })}></button>
				{/each}
			</div>
			<button role="menuitem" onclick={() => prefs.railAction({ color: f, value: null })}>No colour</button>
		{/if}
		<button role="menuitem" onclick={() => prefs.railAction({ move: menu.item, delta: -1 })}>Move up</button>
		<button role="menuitem" onclick={() => prefs.railAction({ move: menu.item, delta: 1 })}>Move down</button>
		{#if 'folder' in menu.item}
			{@const f = menu.item.folder}
			<button role="menuitem" onclick={() => prefs.railAction({ dissolve: f })}>Dissolve folder</button>
		{/if}
	</div>
{/if}

<style>
	.waiting {
		position: absolute;
		top: 4px;
		right: 4px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--cta);
	}
	.icon {
		width: 100%;
		height: 100%;
		border-radius: inherit;
		object-fit: cover;
	}
	.slot {
		display: grid;
		place-items: center;
		flex: none;
		border-radius: var(--h-radius-xl);
	}
	.slot.over {
		outline: 2px dashed var(--accent);
		outline-offset: 2px;
	}
	.end {
		flex: 1;
		min-height: 12px;
		width: 100%;
	}
	.item.muted {
		opacity: 0.55;
	}
	.item.unavailable {
		opacity: 0.4;
		filter: grayscale(1);
		outline: 2px dashed var(--text-muted);
		outline-offset: -2px;
	}
	.item.folder {
		background: var(--folder, var(--bg-raised));
		color: var(--h-rail-icon-hover);
	}
	.members {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		padding: 0.4rem 0;
		width: 56px;
		border-radius: 14px;
		background: var(--bg-hover);
	}
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 40;
	}
	.menu {
		position: fixed;
		left: 78px;
		z-index: 41;
		display: grid;
		width: 210px;
		padding: 6px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--bg-raised);
		box-shadow: var(--shadow);
	}
	.menu button {
		padding: 6px 12px;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: transparent;
		color: var(--text);
		text-align: left;
	}
	.menu button.danger {
		color: var(--danger);
	}
	.menu button:hover {
		background: var(--bg-hover);
	}
	.swatches {
		display: flex;
		gap: 6px;
		padding: 4px 12px;
	}
	.menu .swatch {
		width: 20px;
		height: 20px;
		padding: 0;
		border-radius: 50%;
	}
	.rail {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		width: 72px;
		padding: 0.75rem 0;
		background: var(--bg-rail);
		overflow-y: auto;
		scrollbar-width: none;
	}
	hr {
		width: 32px;
		margin: 0;
		border: 0;
		border-top: 1px solid var(--border);
	}
	.item {
		position: relative;
		display: grid;
		place-items: center;
		flex: none;
		width: 48px;
		height: 48px;
		border: 0;
		border-radius: 50%;
		background: hsl(var(--hue, 200) 38% 34%);
		color: var(--h-rail-icon-hover);
		font-weight: 700;
		text-decoration: none;
		transition:
			border-radius 0.15s,
			background 0.15s;
	}
	.item:hover,
	.item.active {
		border-radius: var(--h-radius-xl);
	}
	.item.active::before {
		content: '';
		position: absolute;
		left: -12px;
		width: 4px;
		height: 28px;
		border-radius: 0 4px 4px 0;
		background: var(--text);
	}
	.home,
	.add {
		background: var(--bg-raised);
		color: var(--accent);
	}
	.home.active {
		background: var(--accent);
		color: var(--accent-text);
	}
	.badge {
		position: absolute;
		right: -4px;
		bottom: -4px;
		min-width: 18px;
		padding: 0 5px;
		border-radius: 9px;
		border: 2px solid var(--bg-rail);
		background: var(--cta);
		color: var(--cta-text);
		font-size: 0.7rem;
		font-weight: 700;
		line-height: 14px;
		text-align: center;
	}
	.pip {
		position: absolute;
		left: -12px;
		width: 4px;
		height: 8px;
		border-radius: 0 4px 4px 0;
		background: var(--text);
	}
</style>
