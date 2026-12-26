<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { CreateCommunityForm } from '../logic/creation.svelte';
	import { communityEntry, invitePath, parseInvite } from '../logic/routes';
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	/** "Join with an invite" and "Create a community". Here and not in the community rail: a
	 * phone's drawer does not show the rail on its Messages tab. */
	const app = useApp();
	let creating = $state(false);
	let joining = $state(false);
	let inviteInput = $state('');

	function join(e: SubmitEvent) {
		e.preventDefault();
		const { code, host } = parseInvite(inviteInput, [page.url.host, page.url.hostname]);
		if (!code) return;
		joining = false;
		inviteInput = '';
		app.navOpen = false;
		// A client-side navigation: the app is already loaded.
		void goto(invitePath(code, host));
	}

	/** The "Create a community" dialog: asks the home server first, and another one on "Check". */
	let form = $state.raw<CreateCommunityForm | null>(null);
	function openCreate() {
		const f = new CreateCommunityForm(
			(host) => app.backend.creationCheck(host),
			async (name, host) => {
				const c = await app.createCommunityChoosing(name, host);
				if (!c) return;
				creating = false;
				app.navOpen = false;
				void goto(communityEntry(c.id, app.structure[c.id]));
			}
		);
		form = f;
		creating = true;
		app.backend.creationCheck(null).then((c) => f.homeChecked(c), () => {});
	}

	$effect(() => {
		if (app.railAsk === 'create') openCreate();
		else if (app.railAsk === 'join') joining = true;
		if (app.railAsk) app.railAsk = null;
	});
</script>

<!-- The desktop's "Join with an invite": paste a link or a code. -->
<Dialog pop bind:open={joining} title="Join with an invite">
	<form onsubmit={join}>
		<div class="field">
			<label for="invite-input">Invite link or code</label>
			<!-- svelte-ignore a11y_autofocus -->
			<input id="invite-input" class="input" bind:value={inviteInput} autofocus autocomplete="off" />
		</div>
		<button class="btn primary" disabled={!inviteInput.trim()}>Continue</button>
	</form>
</Dialog>

<Dialog pop bind:open={creating} title="Create a community">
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
		color: var(--ok);
	}
	.notice {
		padding: 0.6rem 0.8rem;
		border-radius: var(--h-radius-md);
		background: var(--bg-hover);
		font-size: 0.85rem;
	}
	.where,
	.host {
		display: flex;
		gap: 0.4rem;
		margin-bottom: 0.8rem;
	}
</style>
