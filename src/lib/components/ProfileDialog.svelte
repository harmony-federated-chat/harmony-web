<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { plainText } from '../logic/errors';
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import type { ProfileFields, ProfileView } from '../backend/types';
	import { seenBio, seenPicture } from '../logic/own-profile';
	import { dateText } from '../logic/profile';
	import { cardActions, cardFacts, roleChips, ROLE_LIMIT } from '../logic/profile-card';
	import { communityPath } from '../logic/routes';
	import { otherServer } from '../logic/operator';
	import { hueFor } from '../logic/members';
	import { hexOf } from '../logic/roles.svelte';
	import Avatar from './Avatar.svelte';
	import Dialog from './Dialog.svelte';
	import Icon from './Icon.svelte';
	import Markdown from './Markdown.svelte';
	import type { MemberRoles } from '../logic/roles.svelte';

	/** The profile card (desktop `view_profile.rs`): banner, avatar with the status beside it, name,
	 * bio, role chips, dates, communities in common, one button, and the rest behind "…". */
	const app = useApp();
	let open = $state(false);
	let view = $state<ProfileView | null>(null);
	let error = $state<string | null>(null);
	let busy = $state(false);
	const target = $derived(app.profileOpen);
	/** The roles that can be given and taken here; only for who may manage roles. */
	let roles = $state.raw<MemberRoles | null>(null);
	const mayManageRoles = $derived(!!target?.communityId && app.permsOf(target.communityId).manageRoles);
	/** The "…" menu, the list behind "+", the whole bio and all the roles. */
	let menu = $state(false);
	let adding = $state(false);
	let allBio = $state(false);
	let allRoles = $state(false);
	let bioCut = $state(false);
	/** The bio that was last measured as wholly readable here; `null` if it was not. */
	let readable = $state<string | null>(null);

	/** A fresh list of what can be changed, from the roles the profile shows. */
	async function loadRoles(v: ProfileView) {
		const t = target;
		if (!t?.communityId || !app.permsOf(t.communityId).manageRoles) return;
		const c = t.communityId;
		const held = v.roles.filter((r) => r.id !== c);
		const list = app.manage.memberRoles(c, t.userId, held.map((r) => r.id), Math.max(0, ...held.map((r) => r.position)));
		await app.manage.loadMemberRoles(c, list);
		if (t === app.profileOpen) roles = list;
	}

	async function setRole(id: string, on: boolean) {
		const t = target;
		const list = roles;
		if (!t || !list || list.busy) return;
		adding = false;
		busy = true;
		error = null;
		list.toggle(id, on);
		await list.save();
		busy = false;
		if (t !== app.profileOpen) return;
		if (!list.done) error = list.note;
		try {
			const v = await app.backend.profileOf(t.userId, { communityId: t.communityId });
			if (t !== app.profileOpen) return;
			view = v;
			await loadRoles(v);
		} catch (e) {
			error = plainText(e);
		}
	}
	const offset = () => -new Date().getTimezoneOffset();

	$effect(() => {
		open = target !== null;
		if (!target) return;
		const t = target;
		view = null;
		roles = null;
		error = null;
		menu = adding = allBio = allRoles = false;
		readable = null;
		app.backend.profileOf(t.userId, { communityId: t.communityId }).then(
			(v) => {
				if (t !== app.profileOpen) return;
				view = v;
				void loadRoles(v);
			},
			(e) => (error = plainText(e))
		);
	});
	$effect(() => {
		if (!open && app.profileOpen) app.profileOpen = null;
	});

	/** The own card follows the own profile. */
	$effect(() => {
		void app.own.profile;
		const t = untrack(() => target);
		if (!t || t.userId !== app.me?.id || !untrack(() => view)) return;
		app.backend.profileOf(t.userId, { communityId: t.communityId }).then(
			(v) => t === app.profileOpen && (view = v),
			() => {}
		);
	});

	/** The own values on this card are seen: they are told, for the profile to be signed. */
	$effect(() => {
		const own = view?.mine;
		if (!own || !mine || !target) return;
		const seen: Partial<ProfileFields> = {};
		if (own.name !== undefined) seen.name = own.name;
		if (own.bio === '' || (own.bio !== undefined && own.bio === readable)) seen.bio = own.bio;
		for (const key of ['avatar', 'banner'] as const) {
			const id = own[key];
			if (id === undefined) continue;
			const value = seenPicture(id, id ? app.pictureUrl({ user: target.userId, image: id }) : undefined);
			if (value !== undefined) seen[key] = value;
		}
		app.own.shown(seen);
	});

	/** The own pictures by their ids, so that what is drawn is what is told. */
	const ownPicture = (id: string | undefined) => (id && target ? { user: target.userId, image: id } : undefined);

	const user = $derived(view?.user ?? (target ? app.users[target.userId] : undefined));
	const mine = $derived(!!target && target.userId === app.me?.id);
	// Somebody else's persona where the page was opened from: nothing of the account's profile
	// shows (chat spec §2.11), only the address, which the place shows anyway. The same for
	// somebody the place says nothing about.
	const place = $derived(target?.communityId ?? target?.place);
	const there = $derived(target && !mine ? app.shownIn(place, target.userId) : undefined);
	const persona = $derived(target && !mine ? app.personaIn(place, target.userId) : undefined);
	const masked = $derived(!!persona || !!there?.hidden);
	const shown = $derived(masked ? there : undefined);
	const name = $derived(shown?.name ?? user?.displayName ?? target?.userId ?? 'Profile');
	const facts = $derived(view ? cardFacts(view, masked, persona, mine) : null);
	const line = $derived(target ? app.statusLineOf(target.userId) : null);
	/** Their server, when it is another one. */
	const foreign = $derived(target ? otherServer(user?.handle ?? target.userId, app.me?.handle) : null);
	const actions = $derived(target ? cardActions({ mine, blocked: app.isBlocked(target.userId), hasStatus: !!app.statuses[target.userId]?.custom, foreign: !!foreign }) : null);
	const chips = $derived(roleChips(view?.roles ?? [], roles?.set ?? null, roles?.locked ?? false));
	const held = $derived(allRoles ? chips.held : chips.held.slice(0, ROLE_LIMIT));
	// The dot, not for somebody the place says nothing about.
	const presence = $derived(target && !there?.hidden ? app.users[target.userId]?.presence : undefined);
	const banner = $derived(
		target && facts?.hasBanner
			? app.pictureUrl(masked ? { user: target.userId, image: persona?.banner } : (ownPicture(view?.mine?.banner) ?? { user: target.userId, kind: 'banner' }))
			: undefined
	);

	/** Whether the bio is longer than what shows of it, and whether all of it can be read; measured
	 * again for another text, and when a spoiler is uncovered. */
	const measure = (text: string) => (el: HTMLElement) => {
		const check = () => {
			bioCut = el.scrollHeight > el.clientHeight + 1;
			readable = seenBio(el, text);
		};
		const sizes = new ResizeObserver(check);
		sizes.observe(el);
		if (el.firstElementChild) sizes.observe(el.firstElementChild);
		const changes = new MutationObserver(check);
		changes.observe(el, { childList: true, subtree: true });
		return () => {
			sizes.disconnect();
			changes.disconnect();
		};
	};

	async function message() {
		if (!target) return;
		busy = true;
		try {
			const dm = await app.messageChoosing(target.userId);
			if (!dm) return;
			app.profileOpen = null;
			app.lanes.openPlace({ community: null, channel: dm.id }, 'auto');
			app.fieldRequest = { id: dm.id, why: 'asked' };
		} catch (e) {
			error = plainText(e);
		} finally {
			busy = false;
		}
	}

	async function openCommunity(id: string) {
		app.profileOpen = null;
		await goto(communityPath(id));
	}

	function setStatus() {
		app.profileOpen = null;
		app.statusOpen = true;
	}

	function pick(kind: 'status' | 'report-server' | 'block') {
		menu = false;
		if (kind === 'status') setStatus();
		else if (kind === 'report-server') {
			const domain = foreign;
			app.profileOpen = null;
			if (domain) app.manage.openServerReport(domain);
		} else if (target) app.askBlock(target.userId, place);
	}

	let more: HTMLButtonElement | undefined = $state();
	async function toggleMenu(e: MouseEvent) {
		menu = !menu;
		const card = (e.currentTarget as HTMLElement).closest('.card');
		await tick();
		card?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
	}

	/** Escape closes an open menu or list first, not the card. */
	function escape(e: KeyboardEvent) {
		if (e.key !== 'Escape' || (!menu && !adding)) return;
		e.preventDefault();
		e.stopPropagation();
		if (menu) more?.focus();
		menu = adding = false;
	}
	import StatusLine from './StatusLine.svelte';
</script>

<Dialog bind:open title={name} near={target?.near} bare>
	{#if target}
		<!-- The card itself takes the focus, so that no button is ringed when it opens. -->
		<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events, a11y_autofocus -->
		<div class="card" data-testid="profile-card" tabindex="-1" autofocus onkeydown={escape} onclick={(e) => menu && !(e.target as Element).closest('.more, .menu') && (menu = false)}>
			<div class="banner" class:pictured={!!banner} style:--hue={hueFor(shown?.seed ?? target.userId)}>
				{#if banner}<img src={banner} alt="Banner" />{/if}
				{#if actions?.menu.length}
					<button bind:this={more} class="more" aria-label="More" aria-haspopup="menu" aria-expanded={menu} onclick={toggleMenu}>…</button>
				{/if}
			</div>
			{#if menu && actions}
				<div class="menu" role="menu" aria-label="More">
					{#each actions.menu as a (a.kind)}
						<button role="menuitem" class:danger={a.danger} onclick={() => pick(a.kind)}>{a.label}</button>
					{/each}
				</div>
			{/if}
			<div class="content">
				<div class="head">
					<span class="face"><Avatar id={shown?.seed ?? target.userId} name={name} size={80} {presence} self={mine} picture={shown ? shown.picture : view?.mine ? ownPicture(view.mine.avatar) : view && !view.hasAvatar ? undefined : { user: target.userId }} /></span>
					{#if line}
						<p class="bubble" title={line}><StatusLine userId={target.userId} /></p>
					{:else if mine}
						<button class="bubble unset" onclick={setStatus}><Icon name="plus" size={16} /> Set a status</button>
					{/if}
				</div>
				<div>
					<h3>{name}</h3>
					<div class="handle">{user?.handle ?? target.userId}</div>
				</div>
				{#if !view && !error}<p class="quiet">Loading…</p>{/if}
				{#if error}<p class="error" role="alert">{error}</p>{/if}
				{#if facts && view}
					{#if facts.bio}
						<div>
							<div class="bio" class:all={allBio} {@attach measure(facts.bio)}><div><Markdown blocks={app.markdown(facts.bio)} ctx={app.mdContext()} /></div></div>
							{#if bioCut || allBio}<button class="link quiet" onclick={() => (allBio = !allBio)}>{allBio ? 'Show less' : 'Show all'}</button>{/if}
						</div>
					{/if}
					{#if view.note && !masked}<p class="quiet">{view.note}</p>{/if}
					{#if chips.held.length || chips.addable.length}
						<ul class="roles" aria-label="Roles">
							{#each held as r (r.id)}
								<li>
									<span class="swatch" style:background={r.color}></span>
									<span class="rname" title={r.name}>{r.name}</span>
									{#if r.removable}<button class="x" aria-label="Remove {r.name}" disabled={busy} onclick={() => setRole(r.id, false)}>×</button>{/if}
								</li>
							{/each}
							{#if chips.held.length > ROLE_LIMIT}
								<li><button class="fold" onclick={() => (allRoles = !allRoles)}>{allRoles ? 'Less' : `${chips.held.length - ROLE_LIMIT} more`}</button></li>
							{/if}
							{#if chips.addable.length}
								<li><button class="fold" aria-label="Add role" aria-expanded={adding} disabled={busy} onclick={() => (adding = !adding)}>+</button></li>
							{/if}
						</ul>
					{/if}
					{#if adding}
						<ul class="add" role="menu" aria-label="Add role">
							{#each chips.addable as r (r.id)}
								<li role="none">
									<button role="menuitem" onclick={() => setRole(r.id, true)}><span class="swatch" style:background={hexOf(r.color) || null}></span><span class="rname">{r.name}</span></button>
								</li>
							{/each}
						</ul>
					{/if}
					<div class="facts">
						{#if facts.joined}<span>Joined {dateText(facts.joined, offset())}</span>{/if}
						{#if facts.created}<span>Account made {dateText(facts.created, offset())}</span>{/if}
					</div>
					{#if facts.mutual.length}
						<div class="mutual">
							<span>{facts.mutual.length} in common:</span>
							{#each facts.mutual as c (c.id)}
								<button class="link" onclick={() => openCommunity(c.id)}>{c.name}</button>
							{/each}
						</div>
					{/if}
				{/if}
				{#if actions?.main === 'edit'}
					<a class="btn primary main" href="/settings" onclick={() => (app.profileOpen = null)}>Edit profile</a>
				{:else if actions?.main === 'unblock'}
					<button class="btn main" onclick={() => app.unblock(target.userId)}>Unblock</button>
				{:else if actions}
					<button class="btn primary main" disabled={busy} onclick={message}>Message</button>
				{/if}
			</div>
		</div>
	{/if}
</Dialog>

<style>
	.card {
		position: relative;
		overflow-wrap: anywhere;
		outline: none;
	}
	.banner {
		position: relative;
		height: 72px;
		/* No picture: a band in the person's own hue, as their letters have. */
		background: hsl(var(--hue) 45% 38%);
	}
	.banner.pictured {
		height: 104px;
	}
	.banner img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.more {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 2rem;
		height: 2rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: color-mix(in srgb, var(--bg-raised) 85%, transparent);
		color: var(--text);
		font-weight: 700;
		line-height: 1;
	}
	.menu {
		position: absolute;
		z-index: 2;
		top: 46px;
		right: 8px;
		display: grid;
		min-width: 10rem;
		padding: 6px;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		background: var(--bg-sidebar);
		box-shadow: var(--shadow);
	}
	.menu button,
	.add button {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		width: 100%;
		padding: 5px 10px;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text);
		text-align: left;
	}
	.menu button:hover,
	.add button:hover {
		background: var(--bg-hover);
	}
	.menu button.danger {
		color: var(--danger);
	}
	.content {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.6rem;
		padding: 0 0.9rem 0.9rem;
	}
	.head {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		min-height: 48px;
	}
	/* The picture overlaps the banner's lower edge, ringed in the card's colour. */
	.face {
		position: relative;
		display: flex;
		margin-top: -40px;
		border: 4px solid var(--bg-raised);
		border-radius: 50%;
		background: var(--bg-raised);
	}
	.face :global(.dot) {
		right: 1px;
		bottom: 1px;
		width: 18px;
		height: 18px;
		border: 3px solid var(--bg-raised);
	}
	.bubble {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		min-width: 0;
		margin: 0.4rem 0 0;
		padding: 0.4rem 0.7rem;
		border: 1px solid var(--border);
		border-radius: 4px 14px 14px 14px;
		background: var(--bg-input);
		color: var(--text-muted);
		font-size: 0.85rem;
		text-align: left;
	}
	.bubble.unset {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-style: italic;
	}
	h3,
	p {
		margin: 0;
	}
	/* The name is set in the serif, like the desktop's profile. */
	h3 {
		font-family: var(--h-font-serif);
		font-weight: 500;
		font-size: 1.35rem;
		line-height: 1.25;
	}
	.handle {
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.quiet,
	.facts,
	.mutual {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.bio {
		max-height: 4.2em;
		overflow: hidden;
		white-space: pre-wrap;
		font-size: 0.9rem;
		line-height: 1.4;
	}
	.bio.all {
		max-height: none;
	}
	.error {
		color: var(--danger);
		font-size: 0.85rem;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.roles {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.roles li {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		max-width: 100%;
		min-height: 1.6rem;
		padding-left: 0.5rem;
		padding-right: 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-sm);
		font-size: 0.8rem;
	}
	.roles li:has(.x) {
		padding-right: 0;
	}
	.roles li:has(.fold) {
		padding: 0;
	}
	.swatch {
		flex: none;
		width: 0.7rem;
		height: 0.7rem;
		border-radius: 50%;
		background: var(--text-faint);
	}
	.rname {
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.x,
	.fold {
		align-self: stretch;
		min-width: 1.6rem;
		padding: 0 0.4rem;
		border: 0;
		border-radius: var(--h-radius-sm);
		background: none;
		color: var(--text-muted);
	}
	.x:hover,
	.fold:hover {
		background: var(--bg-hover);
		color: var(--text);
	}
	.add {
		max-height: 9rem;
		overflow-y: auto;
		padding: 4px;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		column-gap: 0.8rem;
	}
	.facts:empty {
		display: none;
	}
	.mutual {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 0.5rem;
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		text-align: left;
	}
	.link.quiet {
		color: var(--text-muted);
		font-weight: 600;
	}
	.main {
		width: 100%;
		margin-top: 0.2rem;
	}
	@media (max-width: 760px) {
		.content {
			padding-bottom: calc(0.9rem + env(safe-area-inset-bottom));
		}
		.more {
			width: 2.75rem;
			height: 2.75rem;
		}
		.menu {
			top: 58px;
		}
		.menu button,
		.add button,
		.bubble.unset,
		.main {
			min-height: 2.75rem;
		}
		/* Small to look at, 44 px to press. */
		.roles {
			row-gap: 0.9rem;
		}
		.roles li {
			min-height: 1.9rem;
		}
		.x,
		.fold {
			min-width: 2.75rem;
		}
		.x,
		.fold,
		.link {
			position: relative;
		}
		.x::after,
		.fold::after,
		.link::after {
			content: '';
			position: absolute;
			inset: 50% 0 auto;
			height: 2.75rem;
			translate: 0 -50%;
		}
		.mutual {
			row-gap: 1.6rem;
		}
	}
</style>
