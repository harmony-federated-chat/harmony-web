<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import Avatar from '../../lib/components/Avatar.svelte';
	import Icon from '../../lib/components/Icon.svelte';
	import KeyBackup from '../../lib/components/KeyBackup.svelte';
	import { useApp } from '../../lib/state/context';
	import type { Theme } from '../../lib/state/app.svelte';

	const app = useApp();
	const themes: { id: Theme; label: string }[] = [
		{ id: 'dark', label: 'Dark' },
		{ id: 'light', label: 'Light' },
		{ id: 'system', label: 'Match system' }
	];
	let section = $state<'account' | 'backup' | 'sessions' | 'appearance'>('account');
	let revoking = $state<string | null>(null);

	$effect(() => {
		void app.loadSessions();
	});

	async function revoke(id: string) {
		revoking = id;
		try {
			await app.revokeSession(id);
		} finally {
			revoking = null;
		}
	}

	async function logout() {
		await app.logout();
		await goto('/login');
	}

	const when = (ts: number) => new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
</script>

<svelte:head><title>Settings · Harmony</title></svelte:head>

<div class="page">
	<nav aria-label="Settings sections">
		<a class="back" href="/channels/@me"><Icon name="chevron" size={14} /> Back to chat</a>
		{#each [['account', 'My account'], ['backup', 'Key backup'], ['sessions', 'Sessions'], ['appearance', 'Appearance']] as [id, label]}
			<button
				class:active={section === id}
				aria-current={section === id ? 'page' : undefined}
				onclick={() => (section = id as typeof section)}>{label}</button
			>
		{/each}
		<button class="logout" onclick={logout}><Icon name="logout" size={16} /> Log out</button>
	</nav>

	<main>
		{#if section === 'account' && app.me}
			<h1>My account</h1>
			<div class="card account">
				<Avatar id={app.me.id} name={app.me.displayName} size={72} />
				<div>
					<strong>{app.me.displayName}</strong>
					<div class="muted">{app.me.handle}</div>
				</div>
			</div>
			<p class="muted">
				Your identity lives on your home server. Your handle works on every polyproto server, and you
				sign in with a passkey.
			</p>
		{:else if section === 'backup'}
			<KeyBackup />
		{:else if section === 'sessions'}
			<h1>Sessions</h1>
			<p class="muted">Each device you are signed in on has its own session. Revoke any you do not recognise.</p>
			<ul class="sessions">
				{#each app.sessions as s (s.id)}
					<li class="card">
						<div>
							<strong>{s.device}</strong>
							{#if s.current}<span class="tag">This device</span>{/if}
							<div class="muted">{s.location} · last active {when(s.lastSeenAt)}</div>
							<div class="muted">Signed in {when(s.createdAt)}</div>
						</div>
						{#if !s.current}
							<button class="btn danger" disabled={revoking === s.id} onclick={() => revoke(s.id)}>
								{revoking === s.id ? 'Revoking…' : 'Revoke'}
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		{:else if section === 'appearance'}
			<h1>Appearance</h1>
			<fieldset>
				<legend>Theme</legend>
				{#each themes as t}
					<label class="radio">
						<input type="radio" name="theme" value={t.id} checked={app.theme === t.id} onchange={() => app.setTheme(t.id)} />
						{t.label}
					</label>
				{/each}
			</fieldset>
		{/if}
	</main>
</div>

<style>
	.page {
		display: grid;
		grid-template-columns: 240px 1fr;
		min-height: 100dvh;
	}
	nav {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 1.5rem 1rem;
		background: var(--bg-sidebar);
		border-right: 1px solid var(--border);
	}
	nav button {
		padding: 0.5rem 0.75rem;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--text-muted);
		text-align: left;
	}
	nav button:hover {
		background: var(--bg-hover);
		color: var(--text);
	}
	nav button.active {
		background: var(--accent-soft);
		color: var(--text);
	}
	.back {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		margin-bottom: 1rem;
		color: var(--text-muted);
		text-decoration: none;
	}
	.back :global(svg) {
		transform: rotate(90deg);
	}
	.logout {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		margin-top: auto;
		color: var(--danger);
	}
	main {
		max-width: 44rem;
		padding: 2rem 2rem 4rem;
	}
	h1 {
		margin-top: 0;
		font-size: 1.5rem;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--bg-raised);
	}
	.account {
		justify-content: flex-start;
		margin-bottom: 1rem;
	}
	.sessions {
		display: grid;
		gap: 0.75rem;
		margin: 1rem 0 0;
		padding: 0;
		list-style: none;
	}
	.tag {
		margin-left: 0.5rem;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent);
		font-size: 0.72rem;
		font-weight: 700;
	}
	fieldset {
		display: grid;
		gap: 0.5rem;
		padding: 1rem 1.25rem;
		border: 1px solid var(--border);
		border-radius: 12px;
	}
	legend {
		padding: 0 0.4rem;
		color: var(--text-muted);
	}
	.radio {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.35rem 0;
	}
	.radio input {
		accent-color: var(--accent);
		width: 1.1rem;
		height: 1.1rem;
	}
	@media (max-width: 760px) {
		.page {
			grid-template-columns: 1fr;
		}
		nav {
			flex-direction: row;
			flex-wrap: wrap;
			border-right: 0;
			border-bottom: 1px solid var(--border);
			padding: 0.75rem;
		}
		.back {
			width: 100%;
			margin-bottom: 0.25rem;
		}
		.logout {
			margin-top: 0;
			margin-left: auto;
		}
		main {
			padding: 1.25rem 1rem 3rem;
		}
	}
</style>
