<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import { channelPath, dmPath } from '../logic/routes';
	import { hueFor, initials } from '../logic/members';
	import Icon from './Icon.svelte';
	import Dialog from './Dialog.svelte';
	import { CreateCommunityForm } from '../logic/creation.svelte';

	let { onnavigate }: { onnavigate?: () => void } = $props();
	const app = useApp();

	let creating = $state(false);
	let joining = $state(false);
	let inviteInput = $state('');

	/** The code of an invite link (`…/invite/<code>`) or a bare code. */
	function inviteCode(input: string): string {
		const text = input.trim();
		const m = /\/invite\/([^/?#\s]+)/.exec(text);
		return m ? decodeURIComponent(m[1]) : text;
	}

	function join(e: SubmitEvent) {
		e.preventDefault();
		const code = inviteCode(inviteInput);
		if (!code) return;
		joining = false;
		inviteInput = '';
		onnavigate?.();
		// A client-side navigation: the app is already loaded.
		void goto(`/invite/${encodeURIComponent(code)}`);
	}

	const inDm = $derived(page.url.pathname.startsWith('/channels/@me'));
	const activeCommunity = $derived(inDm ? undefined : page.params.community);

	function firstChannel(communityId: string) {
		const s = app.structure[communityId];
		if (!s) return null;
		const cats = [...s.categories].sort((a, b) => a.position - b.position);
		const ordered = cats.flatMap((c) =>
			s.channels.filter((ch) => ch.categoryId === c.id).sort((a, b) => a.position - b.position)
		);
		return ordered[0] ?? s.channels[0] ?? null;
	}

	function go(communityId: string) {
		const ch = firstChannel(communityId);
		void goto(ch ? channelPath(communityId, ch.id) : `/channels/${communityId}`);
		onnavigate?.();
	}

	/** The "Create a community" dialog: asks the home server first, and another one on "Check". */
	let form = $state.raw<CreateCommunityForm | null>(null);
	function openCreate() {
		const f = new CreateCommunityForm(
			(host) => app.backend.creationCheck(host),
			async (name, host) => {
				const c = await app.createCommunityOn(name, host);
				creating = false;
				go(c.id);
			}
		);
		form = f;
		creating = true;
		app.backend.creationCheck(null).then((c) => f.homeChecked(c), () => {});
	}
</script>

<nav class="rail" aria-label="Communities">
	<a
		class="item home"
		class:active={inDm}
		href={dmPath()}
		aria-label="Direct messages"
		aria-current={inDm ? 'page' : undefined}
		onclick={() => onnavigate?.()}
	>
		<Icon name="chat" size={22} />
		{#if app.dmUnread().unread > 0}
			<span class="badge" aria-label="{app.dmUnread().unread} unread">{app.dmUnread().unread}</span>
		{/if}
	</a>
	<hr />
	{#each app.communities as c (c.id)}
		{@const u = app.communityUnread(c.id)}
		<button
			class="item"
			class:active={activeCommunity === c.id}
			style:--hue={hueFor(c.id)}
			aria-label="{c.name}{u.unread ? `, ${u.unread} unread` : ''}"
			aria-current={activeCommunity === c.id ? 'page' : undefined}
			title={c.name}
			onclick={() => go(c.id)}
		>
			{#if app.pictureUrl({ community: c.id, kind: 'icon' })}
				<img class="icon" src={app.pictureUrl({ community: c.id, kind: 'icon' })} alt="" />
			{:else}
				{initials(c.name)}
			{/if}
			{#if u.mentions > 0}
				<span class="badge">{u.mentions}</span>
			{:else if u.unread > 0}
				<span class="pip" aria-hidden="true"></span>
			{/if}
		</button>
	{/each}
	<button class="item add" aria-label="Create a community" title="Create a community" onclick={openCreate}>
		<Icon name="plus" size={22} />
	</button>
	<button class="item add" aria-label="Join with an invite" title="Join with an invite" onclick={() => (joining = true)}>
		<Icon name="users" size={20} />
	</button>
</nav>

<!-- The desktop's "Join with an invite": paste a link or a code. -->
<Dialog bind:open={joining} title="Join with an invite">
	<form onsubmit={join}>
		<div class="field">
			<label for="invite-input">Invite link or code</label>
			<!-- svelte-ignore a11y_autofocus -->
			<input id="invite-input" class="input" bind:value={inviteInput} autofocus autocomplete="off" />
		</div>
		<button class="btn primary" disabled={!inviteInput.trim()}>Continue</button>
	</form>
</Dialog>

<Dialog bind:open={creating} title="Create a community">
	{#if form}
		{@const f = form}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void f.submit();
			}}
		>
			<p class="muted">Where should this community live?</p>
			<div class="where" role="group" aria-label="Where">
				<button type="button" class="btn" class:primary={!f.other} aria-pressed={!f.other} onclick={() => f.setOther(false)}>On my server</button>
				<button type="button" class="btn" class:primary={f.other} aria-pressed={f.other} onclick={() => f.setOther(true)}>Another server</button>
			</div>
			{#if f.other}
				<div class="field">
					<label for="community-host">Domain</label>
					<div class="host">
						<input
							id="community-host"
							class="input"
							placeholder="Domain, for example example.org"
							bind:value={f.host}
							autocomplete="off"
							onkeydown={(e) => {
								if (e.key === 'Enter') {
									e.preventDefault();
									void f.check();
								}
							}}
						/>
						<button type="button" class="btn" onclick={() => f.check()}>Check</button>
					</div>
				</div>
				<p class="muted">The server must agree to host communities for people of your server.</p>
			{/if}
			{#if f.verdict && !f.verdict.allowed}
				<p class="error" role="alert">{f.verdict.note}</p>
				{#if !f.other}<p class="muted">You can still create it on another server.</p>{/if}
			{:else if f.verdict && f.other}
				<p class="ok" role="status">This server accepts it.</p>
			{/if}
			<p class="notice">{f.notice}</p>
			{#if !f.blocked && (!f.other || f.host.trim())}
				<div class="field">
					<label for="community-name">Community name</label>
					<!-- svelte-ignore a11y_autofocus -->
					<input id="community-name" class="input" bind:value={f.name} maxlength="48" autofocus autocomplete="off" />
				</div>
			{/if}
			{#if f.error}<p class="error" role="alert">{f.error}</p>{/if}
			<button class="btn primary" disabled={!f.canSubmit}>{f.busy ? 'Working...' : 'Create'}</button>
		</form>
	{/if}
</Dialog>

<style>
	.muted {
		color: var(--text-muted);
	}
	.error {
		color: var(--danger);
	}
	.ok {
		color: var(--ok, #3ba55d);
	}
	.notice {
		padding: 0.6rem 0.8rem;
		border-radius: 8px;
		background: var(--bg-hover);
		font-size: 0.85rem;
	}
	.where,
	.host {
		display: flex;
		gap: 0.4rem;
		margin-bottom: 0.8rem;
	}
	.icon {
		width: 100%;
		height: 100%;
		border-radius: inherit;
		object-fit: cover;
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
		color: #fff;
		font-weight: 700;
		text-decoration: none;
		transition:
			border-radius 0.15s,
			background 0.15s;
	}
	.item:hover,
	.item.active {
		border-radius: 16px;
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
		background: var(--danger);
		color: #fff;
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
