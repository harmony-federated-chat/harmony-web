<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { counted } from '../../lib/logic/text';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { APP_NAME } from '../../lib/app';
	import DownloadLink from '../../lib/components/DownloadLink.svelte';
	import Steps from '../../lib/components/Steps.svelte';
	import Qr from '../../lib/components/Qr.svelte';
	import { NOT_SECURE, safeNext } from '../../lib/logic/invite';
	import { inviteSignupPath } from '../../lib/logic/routes';
	import { DeviceSignInFlow, initialDeviceSignIn } from '../../lib/logic/sign-in';
	import { useApp } from '../../lib/state/context';

	const app = useApp();
	let busy = $state(false);
	let failed = $state('');
	/** Someone who followed an invite link may have no account yet. */
	const signupPath = $derived(inviteSignupPath(page.url.searchParams.get('next')));
	/** Only where the server lets the invite make an account. */
	let signup = $state<string | null>(null);
	$effect(() => {
		const path = signupPath;
		signup = null;
		if (!path) return;
		void app.backend.getInvite(decodeURIComponent(path.split('/')[2])).then(
			(i) => (signup = i?.signup ? path : null),
			() => {}
		);
	});

	const next = () => safeNext(page.url.searchParams.get('next'));
	// Sign in on this device with a code another, signed-in device approves.
	const dev = $state(initialDeviceSignIn());
	const device = new DeviceSignInFlow(app.backend, dev, async () => {
		// Read before: once signed in, the page is on its way elsewhere and `next` is gone.
		const to = next();
		await app.completeSignIn();
		await goto(to);
	});
	/** "Enter a code from my other device", one step at a time. */
	let pasting = $state<'enter' | 'finish' | null>(null);
	let pasted = $state('');
	let pasteError = $state<string | null>(null);

	async function openCode(e: SubmitEvent) {
		e.preventDefault();
		pasteError = null;
		try {
			await app.backend.openSignInCode(pasted);
			pasted = '';
			pasting = 'finish';
		} catch (err) {
			const said = err instanceof Error ? err.message : String(err);
			pasteError = /not secure/.test(said) ? NOT_SECURE : said;
		}
	}

	async function login() {
		busy = true;
		failed = '';
		try {
			const to = next();
			await app.login(page.url.searchParams.get('next') ?? undefined);
			await goto(to);
		} catch (err) {
			// The client library sends nothing to an unencrypted address: trying again is no use.
			failed = /not secure/.test(String(err)) ? NOT_SECURE : 'Sign-in failed. Please try again.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Sign in · {APP_NAME}</title></svelte:head>

<main>
	<div class="card">
		<div class="logo" aria-hidden="true">H</div>
		{#if dev.open}
			<h1>Show a code to approve on my other device</h1>
			<p>On a device where you are already signed in, open Settings, then Approve a sign-in, and enter this code.</p>
			{#if dev.error}
				<p class="error" role="alert">{dev.error}</p>
				<button class="btn primary" onclick={() => device.start()}>Try again</button>
			{:else if dev.code}
				<div class="user-code" aria-label="Sign-in code">{dev.code.code}</div>
				{#if dev.qr}<Qr qr={dev.qr} label="QR code of the sign-in link" size={180} />{/if}
				<p>Waiting for approval. The code works for {counted(Math.round(dev.code.expiresIn / 60), 'minute')}.</p>
			{:else}
				<p>Asking the server for a code…</p>
			{/if}
			<button class="btn" onclick={() => device.cancel()}>Back</button>
		{:else if pasting === 'enter'}
			<Steps step={1} of={2} heading="Enter a code from my other device" focus={false} onback={() => (pasting = null)}>
				<p>There: Settings, Add a device.</p>
				<form class="paste" onsubmit={openCode}>
					<input
						class="input"
						placeholder="Paste the code or link"
						aria-label="Code or link"
						autocomplete="off"
						bind:value={pasted}
						{@attach (el) => el.focus()}
					/>
					<button class="btn primary" type="submit" disabled={!pasted.trim()}>Open</button>
				</form>
				{#if pasteError}<p class="error" role="alert">{pasteError}</p>{/if}
			</Steps>
		{:else if pasting === 'finish'}
			<Steps step={2} of={2} heading="Finish in the new tab" onback={() => (pasting = 'enter')}>
				<p>When it says you can sign in, come back.</p>
				<button class="btn primary" onclick={login} disabled={busy}>{busy ? 'Redirecting…' : 'Sign in'}</button>
				{#if failed}<p class="error" role="alert">{failed}</p>{/if}
			</Steps>
		{:else}
		<h1>Welcome to {APP_NAME}</h1>
		<p>Chat with your communities and friends.</p>
		<button class="btn primary" onclick={login} disabled={busy}>
			{busy ? 'Redirecting…' : 'Sign in'}
		</button>
		{#if failed}
			<p class="error" role="alert">{failed}</p>
		{/if}
		<small>You will be sent to your server's sign-in page to sign in with your passkey.</small>
		<button class="link" onclick={() => device.start()}>Show a code to approve on my other device</button>
		<button class="link" onclick={() => ((pasting = 'enter'), (failed = ''))}>Enter a code from my other device</button>
		{#if signup}
			<p class="signup">
				No account yet? <a href={signup} data-sveltekit-reload>Create one with this invite</a>
			</p>
		{/if}
		<DownloadLink />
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
		border-radius: var(--h-radius-xl);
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
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent);
		font-size: 0.85rem;
	}
	.user-code {
		font-size: 2.2rem;
		font-weight: 800;
		letter-spacing: 0.08em;
	}
	.paste {
		display: flex;
		gap: 0.5rem;
		width: 100%;
	}
	.paste .input {
		flex: 1;
		min-width: 0;
	}
	.paste .btn {
		flex: none;
		width: auto;
	}
	small {
		color: var(--text-faint);
	}
	.error {
		color: var(--danger);
	}
</style>
