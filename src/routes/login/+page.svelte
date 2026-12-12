<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { APP_NAME } from '../../lib/app';
	import { inviteSignupPath } from '../../lib/logic/routes';
	import { useApp } from '../../lib/state/context';

	const app = useApp();
	let busy = $state(false);
	let failed = $state(false);
	/** Someone who followed an invite link may have no account yet. */
	const signup = $derived(inviteSignupPath(page.url.searchParams.get('next')));

	async function login() {
		busy = true;
		failed = false;
		try {
			await app.login(page.url.searchParams.get('next') ?? undefined);
			const next = page.url.searchParams.get('next');
			await goto(next?.startsWith('/') ? next : '/channels/@me');
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Sign in · {APP_NAME}</title></svelte:head>

<main>
	<div class="card">
		<div class="logo" aria-hidden="true">H</div>
		<h1>Welcome to {APP_NAME}</h1>
		<p>Chat with your communities and friends, on any server that speaks polyproto.</p>
		<button class="btn primary" onclick={login} disabled={busy}>
			{busy ? 'Redirecting…' : 'Sign in'}
		</button>
		{#if failed}
			<p class="error" role="alert">Sign-in failed. Please try again.</p>
		{/if}
		<small>You will be sent to your home server to sign in with your passkey.</small>
		{#if signup}
			<p class="signup">
				No account yet? <a href={signup} data-sveltekit-reload>Create one with this invite</a>
			</p>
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
		gap: 1rem;
		justify-items: center;
		width: min(26rem, 100%);
		padding: 2.25rem 2rem;
		border: 1px solid var(--border);
		border-radius: 18px;
		background: var(--bg-main);
		box-shadow: var(--shadow);
		text-align: center;
	}
	.logo {
		display: grid;
		place-items: center;
		width: 56px;
		height: 56px;
		border-radius: 16px;
		background: var(--accent);
		color: var(--accent-text);
		font-size: 1.7rem;
		font-weight: 800;
	}
	h1 {
		margin: 0;
		font-size: 1.5rem;
	}
	p {
		margin: 0;
		color: var(--text-muted);
	}
	.btn {
		width: 100%;
		padding: 0.7rem 1rem;
	}
	small {
		color: var(--text-faint);
	}
	.error {
		color: var(--danger);
	}
</style>
