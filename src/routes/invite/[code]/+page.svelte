<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { InvitePreview } from '../../../lib/backend';
	import Avatar from '../../../lib/components/Avatar.svelte';
	import { channelPath, dmPath } from '../../../lib/logic/routes';
	import { useApp } from '../../../lib/state/context';

	const app = useApp();
	const code = $derived(page.params.code ?? '');
	/** The server of an invite of another server (`?host=`), when the person is signed in at this one. */
	const host = $derived(page.url.searchParams.get('host'));
	let invite = $state<InvitePreview | null | undefined>(undefined);
	let busy = $state(false);
	let error = $state('');

	$effect(() => {
		const c = code;
		const h = host;
		invite = undefined;
		void app.backend.getInvite(c, h).then((i: InvitePreview | null) => (invite = i));
	});

	async function chat() {
		busy = true;
		error = '';
		try {
			const dm = await app.joinDmInvite(code, host);
			await goto(dmPath(dm.id));
		} catch {
			error = 'Could not start the chat. The link may have been revoked.';
		} finally {
			busy = false;
		}
	}

	async function join() {
		busy = true;
		error = '';
		try {
			const c = await app.joinInviteChoosing(code, host);
			if (!c) return;
			const ch = app.structure[c.id]?.channels[0];
			await goto(ch ? channelPath(c.id, ch.id) : `/channels/${c.id}`);
		} catch {
			error = 'Could not join. The invite may have expired.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Invitation · Harmony</title></svelte:head>

<main>
	<div class="card">
		{#if invite === undefined}
			<p role="status">Looking up the invite…</p>
		{:else if invite === null}
			<h1>Invite not found</h1>
			<p>This invite link is invalid or has expired.</p>
			<a class="btn" href="/channels/@me">Back to Harmony</a>
		{:else if invite.kind === 'dm'}
			<Avatar id={invite.code} name={invite.inviterName} size={72} />
			<h1>{invite.inviterName}</h1>
			<p class="count">invites you to chat</p>
			{#if invite.host}<p class="count" data-testid="invite-host">on {invite.host}</p>{/if}
			<button class="btn primary" onclick={chat} disabled={busy}>Start the chat</button>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
		{:else}
			<Avatar id={invite.code} name={invite.communityName} size={72} square />
			<p>{invite.inviterName} invited you to join</p>
			<h1>{invite.communityName}</h1>
			<p class="count">{invite.memberCount} members</p>
			{#if invite.host}<p class="count" data-testid="invite-host">on {invite.host}</p>{/if}
			<button class="btn primary" onclick={join} disabled={busy}>Accept invite</button>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
		{/if}
	</div>
</main>

<style>
	main {
		display: grid;
		place-items: center;
		min-height: 100dvh;
		padding: 1rem;
		background: radial-gradient(900px 500px at 50% -10%, var(--accent-soft), transparent), var(--bg-rail);
	}
	.card {
		display: grid;
		gap: 0.6rem;
		justify-items: center;
		width: min(24rem, 100%);
		padding: 2rem;
		border: 1px solid var(--border);
		border-radius: 18px;
		background: var(--bg-main);
		box-shadow: var(--shadow);
		text-align: center;
	}
	h1 {
		margin: 0;
		font-size: 1.5rem;
	}
	p {
		margin: 0;
		color: var(--text-muted);
	}
	.count {
		margin-bottom: 0.75rem;
		font-size: 0.85rem;
		color: var(--text-faint);
	}
	.error {
		color: var(--danger);
	}
</style>
