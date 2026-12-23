<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// `NewWayFlow`: the step after a loss, the offer of a new backup after a fresh start, and the
	// settings' new recovery code. Nothing closes it while a code is being made or shown.
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	const app = useApp();
	const flow = $derived(app.devices.newWay);
	const ui = $derived(app.devices.newWayUi);
</script>

<Dialog
	bind:open={() => ui.open, (open) => !open && flow.later()}
	title={ui.kind === 'loss'
		? 'Your backup needs a new recovery code'
		: ui.kind === 'remake' && !ui.code
			? 'Make a new backup?'
			: 'Your recovery code'}
	locked={ui.busy || !!ui.code}
>
	{#if ui.code}
		<p>Write it down and keep it safe. It is shown only now.</p>
		<code data-testid="recovery-code">{ui.code}</code>
		<div class="choices">
			<button class="btn primary" onclick={() => flow.saved()}>I saved it</button>
		</div>
	{:else if ui.kind === 'settings'}
		{#if ui.busy}
			<p role="status">Making your recovery code…</p>
		{:else}
			<div class="choices">
				<button class="btn primary" onclick={() => flow.makeCode()}>Try again</button>
				<button class="btn" onclick={() => flow.later()}>Cancel</button>
			</div>
		{/if}
	{:else if ui.kind === 'remake'}
		<p>
			The lost device may know the key of your backup. With it, or with your old recovery code, somebody could let a
			new device in.
			{#if app.devices.revocations}
				Harmony makes a new backup with a new key. Your old recovery code then only opens your older messages.
			{:else}
				Harmony reads the backup, deletes it and makes a new one. Your older backups are deleted too, with any
				messages that are only in them. You may have to confirm twice, and to approve your other devices again.
			{/if}
		</p>
		<div class="choices">
			<button class="btn danger" disabled={ui.busy} onclick={() => flow.remake()}>
				{ui.busy ? 'Working…' : app.devices.revocations ? 'Make a new backup' : 'Delete it and make a new one'}
			</button>
			<button class="btn" disabled={ui.busy} onclick={() => flow.later()}>Later</button>
		</div>
	{:else}
		<p>Your old recovery code and passkey now only open your older messages. New ones are kept only on your devices until you make a new way in.</p>
		<div class="choices">
			<button class="btn primary" disabled={ui.busy} onclick={() => flow.makeCode()}>New recovery code</button>
			<button class="btn" disabled={ui.busy} onclick={() => flow.usePasskey()}>Use passkey</button>
			<button class="btn" disabled={ui.busy} onclick={() => flow.later()}>Later</button>
		</div>
	{/if}
	{#if ui.error}<p class="error" role="alert">{ui.error}</p>{/if}
</Dialog>

<style>
	p {
		margin: 0 0 0.75rem;
	}
	code {
		display: block;
		margin-bottom: 0.75rem;
		font-size: 1.1rem;
		letter-spacing: 0.05em;
		overflow-wrap: anywhere;
		user-select: all;
	}
	.choices {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.error {
		margin-top: 0.75rem;
		color: var(--danger);
	}
</style>
