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
	let name = $state('');
	let busy = $state(false);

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

	async function create(e: SubmitEvent) {
		e.preventDefault();
		if (!name.trim() || busy) return;
		busy = true;
		try {
			const c = await app.createCommunity(name.trim());
			creating = false;
			name = '';
			go(c.id);
		} finally {
			busy = false;
		}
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
	<button class="item add" aria-label="Create a community" title="Create a community" onclick={() => (creating = true)}>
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
	<form onsubmit={create}>
		<div class="field">
			<label for="community-name">Community name</label>
			<!-- svelte-ignore a11y_autofocus -->
			<input id="community-name" class="input" bind:value={name} maxlength="48" autofocus autocomplete="off" />
		</div>
		<button class="btn primary" disabled={!name.trim() || busy}>Create</button>
	</form>
</Dialog>

<style>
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
