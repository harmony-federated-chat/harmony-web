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
	import { FOLDER_COLORS, MAX_FOLDERS, lineAt, sameItem, type Place, type Target } from '../logic/rail.svelte';
	import type { Community, Folder, RailItem } from '../backend/types';

	// `dmShown` and `onhome` are a phone's: the drawer lists the conversations beside the rail.
	let { onnavigate, dmShown, onhome }: { onnavigate?: () => void; dmShown?: boolean; onhome?: () => void } = $props();
	const app = useApp();

	const prefs = app.prefs;
	const community = (id: string): Community | undefined => app.communities.find((c) => c.id === id);
	const folderTitle = (f: Folder) => prefs.rail.title(f.id);
	const openFolder = $derived(prefs.rail.openFolder());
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

	// Dragging (desktop `RailPress`/`RailRelease`): where the item would land is shown while it
	// is held, by the same answer the drop uses (`Rail.place`).
	let dragged = $state.raw<RailItem | null>(null);
	let over = $state.raw<Target | null>(null);
	/** The old place is dimmed only after the browser has taken its picture of the icon. */
	let lifted = $state(false);
	let divider = $state<HTMLElement>();
	const place = $derived<Place>(dragged && over ? prefs.rail.place(dragged, over) : { nothing: true });
	const keyOf = (i: RailItem) => ('community' in i ? 'c' + i.community : 'f' + i.folder);
	const framed = (item: RailItem) => ('group' in place ? sameItem(item, { community: place.group }) : 'into' in place && sameItem(item, { folder: place.into }));

	function stop() {
		dragged = null;
		over = null;
		lifted = false;
	}
	/** Handlers for a stretch of the rail where the pointer means `target(e)`. */
	function area(target: (e: DragEvent) => Target) {
		const aim = (e: DragEvent) => {
			if (!dragged) return false;
			e.preventDefault();
			e.stopPropagation();
			over = target(e);
			return true;
		};
		return {
			ondragover: aim,
			ondrop: (e: DragEvent) => {
				const from = dragged;
				if (!aim(e) || !from || !over) return;
				const to = over;
				stop();
				void prefs.dropOnRail(from, to);
			}
		};
	}
	const box = (e: DragEvent) => (e.currentTarget as HTMLElement).getBoundingClientRect();
	/** Outside the icons: above the first one, or below the last. */
	const outside = area((e) => (e.clientY < (divider?.getBoundingClientRect().bottom ?? 0) + 4 ? { top: true } : { end: true }));
	/** Around the icons of the open folder's column: its head is the start of the folder, the
	 * space below them the end. */
	const columnOf = (folder: string) =>
		area((e) => {
			const head = (e.currentTarget as HTMLElement).firstElementChild!.getBoundingClientRect();
			return e.clientY < head.bottom ? { folderTop: folder } : { folderEnd: folder };
		});
	// The browser may send no `dragend` to an element that is gone: a held item that another
	// device moves or removes ends the drag, so it cannot act on what is dragged later.
	let heldIn: string | null | undefined;
	$effect(() => {
		if (dragged && prefs.rail.listOf(dragged) !== heldIn) stop();
	});
	function dnd(item: RailItem) {
		return {
			draggable: true,
			ondragstart: (e: DragEvent) => {
				heldIn = prefs.rail.listOf(item);
				dragged = item;
				prefs.railMenu = null;
				e.dataTransfer?.setData('text/plain', keyOf(item));
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
				setTimeout(() => (lifted = dragged !== null));
			},
			ondragend: stop,
			// The slot has 4px around the 48px icon.
			...area((e) => ({ item, at: (e.clientY - box(e).top - 4) / 48 })),
			oncontextmenu: (e: MouseEvent) => {
				e.preventDefault();
				prefs.openRailMenu(item, e.clientY);
			}
		};
	}
	function leave(e: DragEvent) {
		if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) over = null;
	}
	/** A column scrolls while something is held near its top or bottom. */
	function scrollEdge(e: DragEvent) {
		if (!dragged) return;
		const column = e.currentTarget as HTMLElement;
		const r = column.getBoundingClientRect();
		if (e.clientY < r.top + 40) column.scrollTop -= 10;
		else if (e.clientY > r.bottom - 40) column.scrollTop += 10;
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

	const inDm = $derived(dmShown ?? page.url.pathname.startsWith('/channels/@me'));
	const activeCommunity = $derived(inDm ? undefined : page.params.community);

	function go(communityId: string) {
		app.keepNav = app.navOpen;
		app.navTab = 'servers';
		void goto(communityEntry(communityId, app.structure[communityId]));
	}
</script>

<nav class="rail" aria-label="Communities" ondragleave={leave}>
	<div class="strip" role="presentation" {...outside} ondragovercapture={scrollEdge}>
	<a
		class="item home"
		class:active={inDm}
		href={dmPath()}
		aria-label={app.requestWaiting ? 'Direct messages, a message request waits' : 'Direct messages'}
		aria-current={inDm ? 'page' : undefined}
		onclick={(e) => {
			// A phone shows the conversations here in the drawer, which stays open.
			if (onhome) {
				e.preventDefault();
				onhome();
			} else onnavigate?.();
		}}
	>
		<Icon name="chat" size={22} />
		{#if app.dmUnread().unread > 0}
			<span class="badge" aria-label="{app.dmUnread().unread} unread">{app.dmUnread().unread}</span>
		{/if}
		{#if app.requestWaiting}
			<span class="waiting" aria-hidden="true"></span>
		{/if}
	</a>
	<hr bind:this={divider} />
	<div class="list">
	{#each prefs.rail.entries as e, i ('folder' in e ? 'f' + e.folder.id : 'c' + e.community)}
		{#if 'community' in e}
			{@const c = community(e.community)}
			{#if c}{@render tile(c, null, i === prefs.rail.entries.length - 1)}{/if}
		{:else}
			{@const f = e.folder}
			{@const u = folderUnread(f)}
			{@const open = openFolder?.id === f.id}
			{@const item = { folder: f.id }}
			{@const line = lineAt(place, item, null, i === prefs.rail.entries.length - 1)}
			<div
				class="slot"
				class:frame={framed(item)}
				class:above={line === 'above'}
				class:below={line === 'below'}
				class:lifted={lifted && dragged && sameItem(dragged, item)}
				role="presentation"
				{...dnd(item)}
			>
				<button
					class="item folder"
					class:open
					style:--folder={f.color ?? undefined}
					aria-label="{f.name ? `Folder ${f.name}` : folderTitle(f)}{u.unread ? `, ${u.unread} unread` : ''}"
					aria-expanded={open}
					title={folderTitle(f)}
					onclick={() => prefs.clickRail({ folder: f.id })}
				>
					{@render face(f)}
					{#if !open && u.mentions > 0}
						<span class="badge">{u.mentions}</span>
					{:else if !open && u.unread > 0}
						<span class="pip" aria-hidden="true"></span>
					{/if}
				</button>
			</div>
		{/if}
	{/each}
	</div>
	<div class="end"></div>
	<button class="item add" aria-label="Create a community" title="Create a community" onclick={() => (app.railAsk = 'create')}>
		<Icon name="plus" size={22} />
	</button>
	<button class="item add" aria-label="Join with an invite" title="Join with an invite" onclick={() => (app.railAsk = 'join')}>
		<Icon name="users" size={20} />
	</button>
	</div>
	{#if openFolder}
		{@const f = openFolder}
		{#key f.id}
			<div class="folder-column" role="presentation" {...columnOf(f.id)} ondragovercapture={scrollEdge}>
				<div class="head">
					<div class="name" title={folderTitle(f)}>{folderTitle(f)}</div>
					<hr />
				</div>
				<div class="members" role="group" aria-label="In {folderTitle(f)}">
					{#each f.communities as id, j (id)}
						{@const c = community(id)}
						{#if c}{@render tile(c, f.id, j === f.communities.length - 1)}{/if}
					{/each}
				</div>
			</div>
		{/key}
	{/if}
</nav>

{#snippet face(f: Folder)}
	{@const inside = f.communities.flatMap((id) => community(id) ?? []).slice(0, 4)}
	<span class="face" aria-hidden="true">
		{#each inside as c (c.id)}
			{@const picture = app.pictureUrl({ community: c.id, kind: 'icon' })}
			<span class="mini" style:--hue={hueFor(c.id)}>
				{#if picture}
					<img class="icon" src={picture} alt="" draggable="false" />
				{:else}
					{initials(c.name)}
				{/if}
			</span>
		{:else}
			<span class="none"><Icon name="folder" size={22} /></span>
		{/each}
	</span>
{/snippet}

{#snippet tile(c: Community, folder: string | null, last: boolean)}
	{@const item = { community: c.id }}
	{@const line = lineAt(place, item, folder, last)}
	{@const u = app.communityUnread(c.id)}
	{@const host = app.unavailable(c.id)}
	{@const note = host ? `The server ${host} is not answering` : ''}
	<div
		class="slot"
		class:frame={framed(item)}
		class:above={line === 'above'}
		class:below={line === 'below'}
		class:lifted={lifted && dragged && sameItem(dragged, item)}
		role="presentation"
		{...dnd(item)}
	>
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
	<div class="menu" class:beside={prefs.rail.listOf(menu.item)} role="menu" style:top="{Math.max(menu.y, 8)}px">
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
		<button role="menuitem" onclick={() => prefs.railAction({ toTop: menu.item })}>Move to top</button>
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
	/* The slots of a list touch, so every height in it means a place. */
	.list,
	.members {
		display: flex;
		flex-direction: column;
		flex: none;
		align-items: center;
		width: 100%;
	}
	.list {
		margin: -4px 0;
	}
	.slot {
		position: relative;
		display: grid;
		place-items: center;
		flex: none;
		align-self: stretch;
		padding: 4px 0;
	}
	/* The line is in the space between the icons, so nothing moves for it. */
	.slot.above::before,
	.slot.below::after {
		content: '';
		position: absolute;
		left: calc(50% - 24px);
		width: 48px;
		height: 4px;
		border-radius: 2px;
		background: var(--mark, var(--h-rail-icon-selected-bg));
	}
	.slot.above::before {
		top: 0;
	}
	.slot.below::after {
		bottom: 0;
	}
	.slot.frame .item {
		outline: 3px solid var(--mark, var(--h-rail-icon-selected-bg));
		border-radius: var(--h-radius-xl);
	}
	.slot.lifted {
		opacity: 0.35;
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
		background: transparent;
	}
	/* The desktop's `folder_face`: a tab, and a body with the first four communities. */
	.face {
		--tint: color-mix(in srgb, var(--folder, var(--bg-selected)) 70%, transparent);
		position: relative;
		display: grid;
		grid-template-columns: repeat(2, 17px);
		grid-template-rows: repeat(2, 17px);
		gap: 3px;
		place-content: center;
		width: 48px;
		height: 41px;
		margin-top: 7px;
		border-radius: 0 8px 8px 8px;
		background: var(--tint);
	}
	.face::before {
		content: '';
		position: absolute;
		left: 0;
		bottom: 100%;
		width: 22px;
		height: 7px;
		border-radius: 5px 5px 0 0;
		background: var(--tint);
	}
	.folder.open .face {
		--tint: var(--folder, var(--bg-selected));
	}
	.mini {
		display: grid;
		place-items: center;
		overflow: hidden;
		border-radius: 5px;
		background: hsl(var(--hue) 38% 34%);
		font-size: 0.45rem;
		line-height: 1;
	}
	.face .none {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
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
	/* Beside the folder's column, and still on a narrow screen. */
	.menu.beside {
		left: min(150px, 100vw - 216px);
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
		background: var(--bg-rail);
	}
	.strip,
	.folder-column {
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 72px;
		min-height: 0;
		padding: 0.75rem 0;
		overflow-y: auto;
		scrollbar-width: none;
	}
	.strip {
		gap: 0.5rem;
	}
	.folder-column {
		/* A sidebar surface, not the rail: the accent shows on it in both themes. */
		--mark: var(--accent);
		box-sizing: border-box;
		background: var(--bg-sidebar);
		border-right: 1px solid var(--border);
	}
	.head {
		display: flex;
		flex-direction: column;
		flex: none;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		padding-bottom: 4px;
	}
	.name {
		box-sizing: border-box;
		width: 100%;
		padding: 0 4px;
		overflow: hidden;
		color: var(--text-muted);
		font-size: 0.7rem;
		font-weight: 700;
		text-align: center;
		text-overflow: ellipsis;
		white-space: nowrap;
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
		/* A picture fills the tile: the browser's own padding would show the colour behind it. */
		padding: 0;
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
	.item.active::before,
	.folder.open::before {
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
