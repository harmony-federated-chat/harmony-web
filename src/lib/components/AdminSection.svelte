<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { counted } from '../logic/text';
	/* Settings, Administration (desktop `view_account.rs::admin_page`); the logic is in `logic/admin.ts`. */
	import { AdminFlow, adminWarning, chatAddress, foreignLabel, initialAdmin, localLabel } from '../logic/admin';
	import { formatAgo } from '../logic/text';
	import { useApp } from '../state/context';
	import Avatar from './Avatar.svelte';

	// `person` is the username of somebody to show at once.
	let { me, demoted, person = null }: { me: string | null; demoted: () => void; person?: string | null } = $props();
	const app = useApp();
	const ui = $state(initialAdmin());
	const flow = new AdminFlow(app.backend, ui, { me: () => me, demoted: () => demoted() });
	$effect(() => {
		void show(person);
	});
	async function show(username: string | null) {
		await flow.load();
		if (!username) return;
		await flow.search(username);
		const user = ui.users?.find((u) => u.username === username);
		if (!user) return;
		await flow.select(user.id);
		await tick();
		document.querySelector('[aria-label="Selected user"]')?.scrollIntoView({ block: 'nearest' });
	}
	const mine = $derived(!!ui.selected && ui.selected.user.username === me);
	// The person's avatar from their chat account, else their letters.
	const address = (username: string) => chatAddress(username, app.me?.id);
	const pictureOf = (username: string) => {
		const fid = address(username);
		return fid ? { user: fid } : undefined;
	};
	const ago = (t?: number) => (t ? formatAgo(Date.now(), t) : 'never signed in');
</script>

{#if ui.notice}<p class="muted" role="status">{ui.notice}</p>{/if}

<h2>Users</h2>
<input class="input" aria-label="Search users" placeholder="Search by name, username or email" value={ui.search} oninput={(e) => flow.search(e.currentTarget.value)} />
<div class="card">
	{#if ui.users === null}
		<span class="muted">Loading...</span>
	{:else if ui.users.length === 0}
		<span class="muted">Nobody matches.</span>
	{:else}
		{#each ui.users as u (u.id)}
			<button class="user" class:sel={ui.selected?.user.id === u.id} data-testid="admin-user-{u.username}" onclick={() => flow.select(u.id)}>
				<Avatar id={address(u.username) ?? u.id} name={u.name} size={32} picture={pictureOf(u.username)} />
				<span class="grow">
					<strong>{u.name}</strong>{#if u.isAdmin}<span class="tag">Admin</span>{/if}
					<span class="muted block">{u.username} - {u.email}</span>
				</span>
				<span class="right">
					<span class:bad={u.disabled}>{u.disabled ? 'disabled' : 'active'}</span>
					<span class="muted block">{ago(u.lastSeen)}</span>
				</span>
			</button>
		{/each}
	{/if}
</div>

{#if ui.selected}
	{@const u = ui.selected.user}
	<div class="card" aria-label="Selected user">
		<div class="row">
			<Avatar id={address(u.username) ?? u.id} name={u.name} size={48} picture={pictureOf(u.username)} />
			<div>
				<strong>{u.name}</strong>
				<div class="muted">{u.username} - {u.email}{u.isAdmin ? ' - admin' : ''}</div>
			</div>
		</div>
		<label class="field"><span>Display name</span><input class="input" bind:value={ui.edit[0]} /></label>
		<label class="field"><span>Email</span><input class="input" bind:value={ui.edit[1]} /></label>
		<div class="row">
			<button class="btn" disabled={ui.busy} onclick={() => flow.saveUser()}>Save</button>
			<button class="btn" disabled={ui.busy} onclick={() => flow.userLink(u.id)}>Make a login link</button>
			{#if !u.adminByConfig}
				{#if ui.armed === `adm:${u.id}`}
					<button class="btn danger" disabled={ui.busy} onclick={() => flow.setAdmin(u.id, !u.isAdmin)}>Really? {u.isAdmin ? 'Remove server admin' : 'Make server admin'}</button>
				{:else}
					<button class="btn" onclick={() => flow.arm(`adm:${u.id}`)}>{u.isAdmin ? 'Remove server admin' : 'Make server admin'}</button>
				{/if}
			{/if}
			{#if u.disabled}
				<button class="btn" disabled={ui.busy} onclick={() => flow.setDisabled(u.id, false)}>Enable</button>
			{:else if ui.armed === `dis:${u.id}`}
				<button class="btn danger" disabled={ui.busy} onclick={() => flow.setDisabled(u.id, true)}>Really? Disable</button>
			{:else}
				<button class="btn" onclick={() => flow.arm(`dis:${u.id}`)}>Disable</button>
			{/if}
			{#if ui.armed === `del:${u.id}`}
				<button class="btn danger" disabled={ui.busy} onclick={() => flow.deleteUser(u.id)}>Really? Delete</button>
			{:else}
				<button class="btn" onclick={() => flow.arm(`del:${u.id}`)}>Delete</button>
			{/if}
		</div>
		{#if u.adminByConfig}
			<span class="muted">Admin (set in server config)</span>
		{:else if ui.armed === `adm:${u.id}`}
			<p class="warn" role="alert">{adminWarning(u, mine)}</p>
		{/if}
		{#if ui.link && !ui.link.signup}
			{@render shown('Login link')}
		{/if}
		<strong>Passkeys</strong>
		{#if ui.selected.passkeys.length === 0}<span class="muted">None yet. A login link lets them add one.</span>{/if}
		{#each ui.selected.passkeys as p (p.id)}
			<div class="row between">
				<span>{p.name}<span class="muted block">Added {p.created.slice(0, 10)}</span></span>
				{#if ui.armed === `pk:${p.id}`}
					<button class="btn danger" disabled={ui.busy} onclick={() => flow.removePasskey(u.id, p.id)}>Really? Remove</button>
				{:else}
					<button class="btn" onclick={() => flow.arm(`pk:${p.id}`)}>Remove</button>
				{/if}
			</div>
		{/each}
		<strong>Sessions</strong>
		{#if ui.selected.sessions.length === 0}<span class="muted">Not signed in anywhere.</span>{/if}
		{#each ui.selected.sessions as s (s.id)}
			<div class="row between">
				<span>{s.device}<span class="muted block">{formatAgo(Date.now(), s.lastActive)}</span></span>
				{#if ui.armed === `ses:${s.id}`}
					<button class="btn danger" disabled={ui.busy} onclick={() => flow.revokeSessions(u.id, s.id)}>Really? Sign out</button>
				{:else}
					<button class="btn" onclick={() => flow.arm(`ses:${s.id}`)}>Sign out</button>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<form class="card" onsubmit={(e) => (e.preventDefault(), void flow.createUser())}>
	<strong>Create a user</strong>
	<label class="field"><span>Username</span><input class="input" bind:value={ui.newUser[0]} /></label>
	<label class="field"><span>Email</span><input class="input" bind:value={ui.newUser[1]} /></label>
	<label class="field"><span>Display name</span><input class="input" bind:value={ui.newUser[2]} /></label>
	<div class="row"><button class="btn primary" type="submit" disabled={ui.busy}>Create</button></div>
</form>

<div class="card" data-testid="signup-links">
	<strong>Signup links</strong>
	<span class="muted">Send one to a new person: they create their own account with a passkey.</span>
	{#if ui.signupLinks === null}
		<span class="muted">Loading...</span>
	{:else if ui.signupLinks.length === 0}
		<span class="muted">No open links.</span>
	{/if}
	{#each ui.signupLinks ?? [] as l (l.id)}
		<div class="row between" data-testid="signup-link">
			<span class="grow"><code>{l.url}</code><span class="muted block">{counted(l.usesLeft, 'use')} left, until {l.expires}</span></span>
			<button class="btn" onclick={() => void navigator.clipboard?.writeText(l.url)}>Copy</button>
			<button class="btn" aria-label="Delete signup link" disabled={ui.busy} onclick={() => flow.deleteSignupLink(l.id)}>Delete</button>
		</div>
	{/each}
	<div class="row"><button class="btn" disabled={ui.busy} onclick={() => flow.makeSignupLink()}>Make a signup link</button></div>
	{#if ui.link?.signup}{@render shown('Signup link')}{/if}
</div>

<div class="card" data-testid="server-settings">
	<strong>Server settings</strong>
	{#if ui.settings === null}
		<span class="muted">Loading...</span>
	{:else}
		{@const s = ui.settings}
		<label class="radio"><input type="checkbox" checked={s.signups} disabled={ui.busy} onchange={() => flow.toggleSignups()} /> Allow signups with a signup link</label>
		<label class="radio"><input type="checkbox" checked={s.emailLoginCodes} disabled={ui.busy} onchange={() => flow.toggleLoginCodes()} /> Offer "email me a login code" at sign-in</label>
		<strong>Who may create communities</strong>
		<div class="row">
			<span class="muted">People of this server:</span>
			<button class="btn" disabled={ui.busy} onclick={() => flow.cycleLocal()}>{localLabel(s.localCreation)}</button>
		</div>
		<div class="row">
			<span class="muted">People of other servers:</span>
			<button class="btn" disabled={ui.busy} onclick={() => flow.cycleForeign()}>{foreignLabel(s.foreignCreation)}</button>
		</div>
		{#if s.foreignCreation === 'allowlist'}
			<div class="row">
				<input class="input" aria-label="Allowed servers" placeholder="example.org, other.example" bind:value={ui.allowDraft} />
				<button class="btn" disabled={ui.busy} onclick={() => flow.saveAllow()}>Save</button>
			</div>
		{/if}
		<span class="muted">{s.smtpConfigured ? 'Email is set up.' : 'Email is not set up, so login codes cannot be sent yet.'}</span>
	{/if}
</div>

{#snippet shown(title: string)}
	{#if ui.link}
		<div class="card inner" role="status" data-testid="admin-link">
			<strong>{title}</strong>
			<span class="muted">For {ui.link.who}. Anyone with it can use it, so send it only to them.</span>
			<code data-testid="admin-link-url">{ui.link.url}</code>
			<div class="row">
				<button class="btn" onclick={() => void navigator.clipboard?.writeText(ui.link!.url)}>Copy link</button>
				<button class="btn" onclick={() => flow.hideLink()}>Hide</button>
			</div>
		</div>
	{/if}
{/snippet}

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		margin-top: 0.75rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-lg);
		background: var(--bg-raised);
	}
	.inner {
		margin-top: 0;
	}
	h2 {
		margin: 1.5rem 0 0.5rem;
		font-size: 1.1rem;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.block {
		display: block;
	}
	.warn,
	.bad {
		color: var(--danger);
	}
	.row {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		align-items: center;
	}
	.between {
		justify-content: space-between;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.field {
		display: grid;
		gap: 0.25rem;
	}
	.user {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.4rem 0.5rem;
		border-radius: var(--h-radius-md);
		text-align: left;
	}
	.user.sel {
		background: var(--accent-soft);
	}
	.right {
		text-align: right;
	}
	.tag {
		margin-left: 0.5rem;
		color: var(--accent);
		font-size: 0.72rem;
		font-weight: 700;
	}
	.radio {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	code {
		word-break: break-all;
	}
</style>
