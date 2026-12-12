<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import type { ProfileView } from '../backend/types';
	import { dateText } from '../logic/profile';
	import { communityPath, dmPath } from '../logic/routes';
	import Avatar from './Avatar.svelte';
	import Dialog from './Dialog.svelte';
	import Markdown from './Markdown.svelte';

	/** A profile page (desktop `view_profile.rs`): banner, avatar, name, status, bio, roles, dates,
	 * communities in common, and a Message button. */
	const app = useApp();
	let open = $state(false);
	let view = $state<ProfileView | null>(null);
	let error = $state<string | null>(null);
	let busy = $state(false);
	const target = $derived(app.profileOpen);
	const offset = () => -new Date().getTimezoneOffset();

	$effect(() => {
		open = target !== null;
		if (!target) return;
		const { userId, communityId } = target;
		view = null;
		error = null;
		app.backend.profileOf(userId, { communityId }).then(
			(v) => target === app.profileOpen && (view = v),
			(e) => (error = e instanceof Error ? e.message : String(e))
		);
	});
	$effect(() => {
		if (!open && app.profileOpen) app.profileOpen = null;
	});

	const user = $derived(view?.user ?? (target ? app.users[target.userId] : undefined));
	const mine = $derived(!!target && target.userId === app.me?.id);
	const line = $derived(target ? app.statusLineOf(target.userId) : null);

	async function message() {
		if (!target) return;
		busy = true;
		try {
			const dm = await app.backend.openDirectConversation([target.userId]);
			if (!app.dm(dm.id)) app.handleEvent({ type: 'conversation.created', conversation: dm });
			app.profileOpen = null;
			await goto(dmPath(dm.id));
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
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

<Dialog bind:open title="Profile">
	{#if target}
		<div class="card">
			<div class="banner">
				{#if view?.hasBanner}
					{@const url = app.pictureUrl({ user: target.userId, kind: 'banner' })}
					{#if url}<img src={url} alt="Banner" />{/if}
				{/if}
			</div>
			<div class="head">
				<Avatar id={target.userId} name={user?.displayName ?? target.userId} size={72} picture={{ user: target.userId }} />
				<div>
					<h3>{user?.displayName ?? target.userId}</h3>
					<div class="muted">{user?.handle ?? target.userId}</div>
				</div>
			</div>
			{#if line}<p class="status">{line}</p>{/if}
			{#if !view && !error}<p class="muted">Loading the full profile…</p>{/if}
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			{#if view}
				{#if view.bio}<div class="bio"><Markdown blocks={app.markdown(view.bio)} ctx={app.mdContext()} /></div>{/if}
				<div class="muted">Server: {view.server}</div>
				{#if view.joined}<div class="muted">Joined this community on {dateText(view.joined, offset())}</div>{/if}
				{#if view.created}<div class="muted">Account made on {dateText(view.created, offset())}</div>{/if}
				{#if view.note}<p class="muted">{view.note}</p>{/if}
				{#if view.roles.length}
					<h4>Roles</h4>
					<ul class="roles">
						{#each view.roles as r (r.id)}
							<li style:border-color={r.color}>{r.name}</li>
						{/each}
					</ul>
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
				<button class="btn primary" disabled={busy} onclick={message}>Message</button>
			{/if}
			<button class="btn" onclick={() => (open = false)}>Close</button>
		</div>
	{/if}
</Dialog>

<style>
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
		margin-top: -2rem;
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
		border-radius: 999px;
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
