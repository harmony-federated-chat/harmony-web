<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { inviteOnServer, serverOrigin } from '../logic/invite';
	import { invitePath } from '../logic/routes';

	/** What someone who is not signed in here can do with an invite of this server. */
	let { code, signup }: { code: string; signup: boolean } = $props();
	let server = $state('');
	let error = $state('');
	let copied = $state(false);

	const path = $derived(invitePath(code, null));
	const link = $derived(`${location.origin}${path}`);
	const here = $derived(`/login?next=${encodeURIComponent(path)}`);

	/** Nothing is told to the other server before this. */
	function go(e: SubmitEvent) {
		e.preventDefault();
		const origin = serverOrigin(server);
		error = origin ? '' : 'Enter a server like example.org, or your address name@example.org.';
		if (!origin) return;
		if (origin === location.origin) void goto(here);
		else location.assign(inviteOnServer(origin, code, location.origin));
	}

	async function copy() {
		copied = await navigator.clipboard.writeText(link).then(
			() => true,
			() => false
		);
	}
</script>

<a class="btn primary" href={here}>I have an account here</a>
<form onsubmit={go}>
	<label for="other-server">I have an account on another server</label>
	<div class="row">
		<input id="other-server" class="input" bind:value={server} placeholder="example.org or name@example.org" autocomplete="off" autocapitalize="off" spellcheck="false" />
		<button class="btn" disabled={!server.trim()}>Continue</button>
	</div>
	{#if error}<p class="error" role="alert">{error}</p>{/if}
	<small>Or open Harmony on your server, choose Join with an invite and paste this link:</small>
	<div class="row">
		<code>{link}</code>
		<button type="button" class="btn" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
	</div>
</form>
{#if signup}
	<a class="btn" href="/invite/{encodeURIComponent(code)}/signup" data-sveltekit-reload>I am new here</a>
{/if}

<style>
	.btn {
		width: 100%;
	}
	form {
		display: grid;
		gap: 0.5rem;
		width: 100%;
		margin: 0.5rem 0;
		text-align: left;
	}
	label {
		font-weight: 600;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}
	.row .btn {
		width: auto;
		flex: none;
	}
	.input,
	code {
		flex: 1;
		min-width: 0;
	}
	code {
		font-size: 0.8rem;
		word-break: break-all;
	}
	small {
		color: var(--text-faint);
	}
	.error {
		margin: 0;
		color: var(--danger);
	}
</style>
