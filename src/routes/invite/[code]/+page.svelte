<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { counted } from '../../../lib/logic/text';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { InvitePreview } from '../../../lib/backend';
	import Avatar from '../../../lib/components/Avatar.svelte';
	import InviteChoices from '../../../lib/components/InviteChoices.svelte';
	import { clip, linkHost, validCode } from '../../../lib/logic/invite';
	import { channelPath, dmPath } from '../../../lib/logic/routes';
	import { useApp } from '../../../lib/state/context';

	const app = useApp();
	const code = $derived(page.params.code ?? '');
	/** The server of an invite of another server (`?host=`), when the person is signed in at this one. */
	const host = $derived(page.url.searchParams.get('host'));
	/** That server as the browser reads it: what is shown, asked and joined. */
	const server = $derived(host === null ? null : linkHost(host));
	let invite = $state<InvitePreview | null | undefined>(undefined);
	let unreachable = $state(false);
	let busy = $state(false);
	let error = $state('');
	let tries = $state(0);

	$effect(() => {
		const c = code;
		const h = host;
		const at = server;
		void tries;
		invite = undefined;
		unreachable = false;
		// Signed out, another server's invite waits for the sign-in (the layout sends there).
		if (h !== null && at !== null && !app.me) return;
		if (!validCode(c) || (h !== null && at === null)) {
			invite = null;
			return;
		}
		// A late answer for an earlier link is dropped.
		let stale = false;
		void app.backend.getInvite(c, at).then(
			(i: InvitePreview | null) => stale || (invite = i),
			() => stale || (unreachable = true)
		);
		return () => (stale = true);
	});

	async function chat() {
		busy = true;
		error = '';
		try {
			const dm = await app.joinDmInvite(code, server);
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
			const c = await app.joinInviteChoosing(code, server);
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
		{#if unreachable}
			<p role="alert">Could not reach {server ?? location.host}.</p>
			<button class="btn primary" onclick={() => tries++}>Try again</button>
		{:else if invite === undefined}
			<p role="status">Looking up the invite…</p>
		{:else if invite === null}
			<h1>This invite does not work</h1>
			<p>The invite link is expired, used up or revoked. Ask the person who sent it for a new one.</p>
			<a class="btn" href="/channels/@me">Back to Harmony</a>
		{:else}
			{@const inviter = clip(invite.inviterName, 80)}
			{#if invite.kind === 'dm'}
				<Avatar id={invite.code} name={inviter} size={72} />
				<h1>{inviter}</h1>
				<p class="count">invites you to chat</p>
			{:else}
				<Avatar
					id={invite.code}
					name={clip(invite.communityName, 80)}
					size={72}
					square
					picture={invite.icon ? { inviteIcon: invite.icon, host: invite.host } : undefined}
				/>
				<p>{inviter} invited you to join</p>
				<h1>{clip(invite.communityName, 80)}</h1>
				<p class="count">{counted(invite.memberCount, 'member')}</p>
			{/if}
			<p class="count" data-testid="invite-host">on {invite.host ?? location.host}</p>
			{#if !app.me}
				<InviteChoices code={invite.code} signup={!!invite.signup} />
			{:else if invite.kind === 'dm'}
				<button class="btn primary" onclick={chat} disabled={busy}>Start the chat</button>
			{:else}
				<button class="btn primary" onclick={join} disabled={busy}>Accept invite</button>
			{/if}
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
		grid-template-columns: minmax(0, 1fr);
		width: min(24rem, 100%);
		padding: 2rem;
		border: 1px solid var(--border);
		border-radius: 18px;
		background: var(--bg-main);
		box-shadow: var(--shadow);
		text-align: center;
	}
	h1 {
		max-width: 100%;
		overflow-wrap: anywhere;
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
