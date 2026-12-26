<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { plainText } from '../logic/errors';
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import type { ProfileView } from '../backend/types';
	import { dateText } from '../logic/profile';
	import { communityPath, dmPath } from '../logic/routes';
	import Avatar from './Avatar.svelte';
	import Dialog from './Dialog.svelte';
	import Markdown from './Markdown.svelte';
	import { canAssign, type MemberRoles } from '../logic/roles.svelte';

	/** A profile page (desktop `view_profile.rs`): banner, avatar, name, status, bio, roles, dates,
	 * communities in common, and a Message button. */
	const app = useApp();
	let open = $state(false);
	let view = $state<ProfileView | null>(null);
	let error = $state<string | null>(null);
	let busy = $state(false);
	const target = $derived(app.profileOpen);
	/** The role checklist ("Manage roles"), once opened. */
	let roles = $state.raw<MemberRoles | null>(null);
	const mayManageRoles = $derived(!!view && !!target?.communityId && app.permsOf(target.communityId).manageRoles);

	async function openRoles() {
		if (!view || !target?.communityId) return;
		const c = target.communityId;
		const current = view.roles.filter((r) => r.id !== c).map((r) => r.id);
		const highest = Math.max(0, ...view.roles.filter((r) => r.id !== c).map((r) => r.position));
		const list = app.manage.memberRoles(c, target.userId, current, highest);
		roles = list;
		await app.manage.loadMemberRoles(c, list);
	}

	// Saved: the profile loads again and the checklist closes.
	$effect(() => {
		if (!roles?.done || !target) return;
		const { userId, communityId } = target;
		roles = null;
		app.backend.profileOf(userId, { communityId }).then((v) => target === app.profileOpen && (view = v), () => {});
	});
	const offset = () => -new Date().getTimezoneOffset();

	$effect(() => {
		open = target !== null;
		if (!target) return;
		const { userId, communityId } = target;
		view = null;
		roles = null;
		error = null;
		app.backend.profileOf(userId, { communityId }).then(
			(v) => target === app.profileOpen && (view = v),
			(e) => (error = plainText(e))
		);
	});
	$effect(() => {
		if (!open && app.profileOpen) app.profileOpen = null;
	});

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
	const bio = $derived(masked ? persona?.bio : view?.bio);
	const line = $derived(target ? app.statusLineOf(target.userId) : null);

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
</script>

<Dialog bind:open title="Profile" near={target?.near}>
	{#if target}
		<div class="card">
			<div class="banner">
				{#if masked ? persona?.banner : view?.hasBanner}
					{@const url = app.pictureUrl(masked ? { user: target.userId, image: persona?.banner } : { user: target.userId, kind: 'banner' })}
					{#if url}<img src={url} alt="Banner" />{/if}
				{/if}
			</div>
			<div class="head">
				<Avatar id={shown?.seed ?? target.userId} name={shown?.name ?? user?.displayName ?? target.userId} size={72} picture={shown ? shown.picture : { user: target.userId }} />
				<div>
					<h3>{shown?.name ?? user?.displayName ?? target.userId}</h3>
					<div class="muted">{user?.handle ?? target.userId}</div>
				</div>
			</div>
			{#if line}<p class="status">{line}</p>{/if}
			{#if !view && !error}<p class="muted">Loading the full profile…</p>{/if}
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			{#if view}
				{#if bio}<div class="bio"><Markdown blocks={app.markdown(bio)} ctx={app.mdContext()} /></div>{/if}
				<div class="muted">Server: {view.server}</div>
				{#if view.joined}<div class="muted">Joined this community on {dateText(view.joined, offset())}</div>{/if}
				{#if view.created && !masked}<div class="muted">Account made on {dateText(view.created, offset())}</div>{/if}
				{#if view.note}<p class="muted">{view.note}</p>{/if}
				{#if view.roles.length}
					<h4>Roles</h4>
					<ul class="roles">
						{#each view.roles as r (r.id)}
							<li style:border-color={r.color}>{r.name}</li>
						{/each}
					</ul>
				{/if}
				{#if mayManageRoles}
					{#if !roles}
						<button class="btn" onclick={openRoles}>Manage roles</button>
					{:else}
						<h4>Manage roles</h4>
						{#if !roles.set}
							<p class="muted">{roles.note ?? 'Loading the roles...'}</p>
						{:else}
							{@const set = roles.set}
							<ul class="checklist">
								{#each set.roles.filter((r) => canAssign(set, r)) as r (r.id)}
									<li>
										<label>
											<input type="checkbox" checked={roles.chosen.has(r.id)} disabled={roles.locked || roles.busy} onchange={(e) => roles?.toggle(r.id, e.currentTarget.checked)} />
											{r.name}
										</label>
									</li>
								{/each}
							</ul>
							{#if roles.note}<p class="muted">{roles.note}</p>{/if}
							<div class="actions">
								<button class="btn primary" disabled={roles.locked || roles.busy} onclick={() => roles?.save()}>{roles.busy ? 'Saving...' : 'Save roles'}</button>
								<button class="btn" onclick={() => (roles = null)}>Cancel</button>
							</div>
						{/if}
					{/if}
				{/if}
				{#if view.mutual.length}
					<h4>Communities in common ({view.mutual.length})</h4>
					<ul class="mutual">
						{#each view.mutual as c (c.id)}
							<li><button class="link" onclick={() => openCommunity(c.id)}>{c.name}</button></li>
						{/each}
					</ul>
				{/if}
			{/if}
		</div>
		<div class="actions">
			{#if mine}
				<button class="btn" onclick={setStatus}>Set custom status</button>
				<a class="btn" href="/settings" onclick={() => (app.profileOpen = null)}>Edit profile</a>
			{:else}
				{#if app.isBlocked(target.userId)}
					<button class="btn" onclick={() => app.unblock(target.userId)}>Unblock</button>
				{:else}
					<button class="btn primary" disabled={busy} onclick={message}>Message</button>
					<button class="btn danger" onclick={() => app.askBlock(target.userId, place)}>Block</button>
				{/if}
			{/if}
			<button class="btn" onclick={() => (open = false)}>Close</button>
		</div>
	{/if}
</Dialog>

<style>
	.checklist {
		margin: 0.3rem 0;
		padding: 0;
		list-style: none;
		max-height: 10rem;
		overflow-y: auto;
	}
	.card {
		display: grid;
		gap: 0.35rem;
	}
	.banner {
		height: 90px;
		margin: -0.25rem -0.25rem 0;
		border-radius: 10px;
		background: var(--accent-soft);
		overflow: hidden;
	}
	.banner img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.head {
		display: flex;
		align-items: flex-end;
		gap: 0.75rem;
		/* Below the banner, not over it (desktop `view_profile.rs`). */
		margin-top: 0.5rem;
		padding: 0 0.5rem;
	}
	h3,
	h4,
	p {
		margin: 0;
	}
	h4 {
		margin-top: 0.5rem;
		font-size: 0.85rem;
	}
	/* The name is set in the serif, like the desktop's profile. */
	.head h3 {
		font-family: var(--h-font-serif);
		font-weight: 500;
		font-size: 1.35rem;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.status {
		color: var(--text-muted);
	}
	.bio {
		white-space: pre-wrap;
	}
	.error {
		color: var(--danger);
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.roles li {
		padding: 0.1rem 0.55rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-full);
		font-size: 0.8rem;
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		justify-content: flex-end;
		margin-top: 1rem;
	}
	.actions a {
		text-decoration: none;
	}
</style>
