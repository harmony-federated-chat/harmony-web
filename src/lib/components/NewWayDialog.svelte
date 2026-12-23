<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// The step after a loss (`NewWayFlow`): a new recovery code or passkey, or "Later".
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	const app = useApp();
	const flow = $derived(app.devices.newWay);
	const ui = $derived(app.devices.newWayUi);
</script>

<Dialog
	bind:open={() => ui.open, (open) => !open && flow.later()}
	title="Your backup needs a new recovery code"
	locked={!!ui.code}
>
	{#if ui.code}
		<p>Write it down and keep it safe. It is shown only now.</p>
		<code data-testid="recovery-code">{ui.code}</code>
		<div class="choices">
			<button class="btn primary" onclick={() => flow.saved()}>I saved it</button>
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
