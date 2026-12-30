<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { clip } from '../logic/invite';
	import { loadsAlone, type InviteRef } from '../logic/invite-card';
	import { channelPath, invitePath } from '../logic/routes';
	import { counted } from '../logic/text';
	import { useApp } from '../state/context';
	import Avatar from './Avatar.svelte';

	let { invite, request, blocked }: { invite: InviteRef; request: boolean; blocked: boolean } = $props();

	const app = useApp();
	/** The message has been on the screen: nothing is loaded before. */
	let seen = $state(false);
	let asked = $state(false);
	const alone = $derived(loadsAlone(invite, { connected: app.connectedHosts, request, blocked }));
	const entry = $derived(app.invites.get(invite));
	const preview = $derived(entry?.state === 'ok' ? entry.preview : undefined);
	const name = $derived(clip((preview?.kind === 'dm' ? preview.inviterName : preview?.communityName) ?? '', 80));
	const description = $derived(clip(preview?.description ?? '', 200));
	const member = $derived(preview && app.memberOf(preview.communityId, invite.host));
	const server = $derived(invite.host ?? location.host);

	function visible(node: HTMLElement) {
		const watch = new IntersectionObserver((e) => {
			if (!e.some((x) => x.isIntersecting)) return;
			seen = true;
			watch.disconnect();
		});
		watch.observe(node);
		return () => watch.disconnect();
	}

	// Also again when a new view has dropped a failure.
	$effect(() => {
		if (seen && (alone || asked) && !entry) untrack(() => void app.invites.load(invite));
	});

	function show() {
		asked = true;
		void app.invites.load(invite, true);
	}

	/** Joining, and writing to the inviter, go the way of the invite page. */
	const open = () => goto(invitePath(invite.code, invite.host));

	function openCommunity() {
		const id = member!.id;
		const ch = app.structure[id]?.channels[0];
		void goto(ch ? channelPath(id, ch.id) : `/channels/${id}`);
	}
</script>

<!-- Of one height until it arrives and without a description, so that the messages seldom move. -->
<div class="invite" role="group" aria-label={name ? `Invite to ${preview?.kind === 'dm' ? 'chat with ' : ''}${name}` : `Invite on ${server}`} {@attach visible}>
	{#if preview}
		<div class="head">
			<Avatar
				id={invite.code}
				{name}
				size={44}
				square={preview.kind !== 'dm'}
				picture={preview.icon ? { inviteIcon: preview.icon, host: invite.host ?? undefined } : undefined}
			/>
			<div class="names">
				<strong>{name}</strong>
				<span>
					{preview.kind === 'dm' ? 'invites you to chat' : counted(preview.memberCount, 'member')}{invite.host ? ` · on ${invite.host}` : ''}
				</span>
			</div>
		</div>
		{#if description}<p class="description">{description}</p>{/if}
		{#if preview.kind === 'dm'}
			<button class="btn primary" aria-label="Message {name}" onclick={open}>Message</button>
		{:else if member}
			<button class="btn" aria-label="Open {name}" onclick={openCommunity}>Open</button>
		{:else}
			<button class="btn primary" aria-label="Join {name}" onclick={open}>Join</button>
		{/if}
	{:else if entry?.state === 'gone'}
		<p class="note">This invite has run out or was withdrawn.</p>
	{:else if entry?.state === 'failed'}
		<p class="note" role="alert">Could not load this invite</p>
		<button class="btn" onclick={show}>Try again</button>
	{:else if entry?.state === 'loading' || alone || asked}
		<p class="note" role="status">Looking up the invite…</p>
	{:else}
		<p class="note">Invite on {server}</p>
		<button class="btn" aria-label="Show invite on {server}" onclick={show}>Show invite</button>
	{/if}
</div>

<style>
	.invite {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 0.5rem;
		box-sizing: border-box;
		width: min(24rem, 100%);
		min-height: 7.25rem;
		margin-top: 0.35rem;
		padding: 0.75rem;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--bg-rail);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
	}
	.names {
		display: grid;
		min-width: 0;
	}
	.names > * {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.names span {
		font-size: 0.8rem;
		color: var(--text-muted);
	}
	p {
		margin: 0;
	}
	.description {
		flex: none;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	.note {
		flex: 1;
		display: grid;
		place-content: center;
		text-align: center;
		overflow-wrap: anywhere;
		color: var(--text-muted);
	}
	.btn {
		flex: none;
		justify-content: center;
	}
</style>
