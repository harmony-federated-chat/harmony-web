<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// "Add a device": the button in Settings and the stepper it opens (`add-device.ts`).
	import { onDestroy, untrack } from 'svelte';
	import { AddDeviceFlow, initialAddDevice, SHARE_WARNING, stepNumber, type AddStep } from '../logic/add-device';
	import { spaced } from '../logic/approval';
	import { serverOf } from '../logic/write';
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';
	import Icon from './Icon.svelte';
	import Qr from './Qr.svelte';
	import Steps from './Steps.svelte';

	const app = useApp();
	const ui = $state(initialAddDevice());
	const flow = new AddDeviceFlow(app.backend, ui, (text) => (app.error = text));
	onDestroy(() => flow.close());

	$effect(() => {
		const notices = app.approvalUi.notices.map((n) => ({ ...n }));
		// Also when a code has just been made.
		void ui.link;
		untrack(() => flow.seen(notices));
	});

	const HEADINGS: Record<AddStep, string> = {
		choose: 'What do you want to add?',
		scan: "Scan this with your phone's camera",
		open: 'Open Harmony on the computer',
		code: 'Enter this code there',
		approve: 'Approve the new device',
		done: 'Done, your new device is signed in'
	};

	const qr = $derived(ui.step === 'scan' && ui.link ? app.backend.qrCode(ui.link.url) : null);
	const compare = $derived(ui.session ? app.approvalUi.codes[ui.session] : undefined);

	/** The link that is in the clipboard; a new link is not. */
	let copied = $state<string | null>(null);

	async function copy(url: string) {
		try {
			await navigator.clipboard.writeText(url);
			copied = url;
		} catch (e) {
			app.error = `Could not copy the link: ${e instanceof Error ? e.message : String(e)}`;
		}
	}

	async function notMe() {
		const session = ui.session!;
		flow.close();
		await app.approval.notMe(session);
	}
</script>

<button class="btn" onclick={() => flow.start()}>Add a device</button>

<Dialog bind:open={() => ui.open, (open) => !open && flow.close()} title="Add a device">
	<Steps
		step={stepNumber(ui.step)}
		of={3}
		heading={HEADINGS[ui.step]}
		onback={ui.step === 'scan' || ui.step === 'open' || ui.step === 'code' ? () => flow.back() : undefined}
	>
		{#if ui.step === 'choose'}
			<div class="choices">
				<button class="choice" onclick={() => flow.choose('phone')}><Icon name="mobile" size={36} />Phone</button>
				<button class="choice" onclick={() => flow.choose('computer')}><Icon name="computer" size={36} />Computer</button>
			</div>
		{:else if ui.step === 'open'}
			<p>Choose "Enter a code from my other device".</p>
			<button class="btn primary" onclick={() => flow.next()}>Next</button>
		{:else if ui.step === 'approve'}
			{#if compare}
				<p>Check that the new device shows the same code.</p>
				<b class="code" aria-label="Comparison code" data-code={compare}>{spaced(compare)}</b>
				<button class="btn primary" disabled={app.approvalUi.busy} onclick={() => app.approval.approve(ui.session!)}>It matches, approve</button>
			{:else}
				<p>Then it can read your messages.</p>
				<button class="btn primary" disabled={app.approvalUi.busy || !!app.approvalUi.comparing} onclick={() => app.approval.compare(ui.session!)}>
					{app.approvalUi.comparing ? 'Waiting for the new device…' : 'Approve'}
				</button>
			{/if}
			<button class="quiet" disabled={app.approvalUi.busy} onclick={notMe}>This wasn't me</button>
		{:else if ui.step === 'done'}
			<button class="btn primary" onclick={() => flow.close()}>Close</button>
		{:else if ui.busy}
			<p role="status">Making the code…</p>
		{:else if ui.error}
			<p class="error" role="alert">{ui.error}</p>
			<button class="btn primary" onclick={() => flow.newCode()}>Try again</button>
		{:else if ui.expired}
			<p role="alert">This code has run out.</p>
			<button class="btn primary" onclick={() => flow.newCode()}>New code</button>
		{:else if ui.link}
			<p class="warning">{SHARE_WARNING}</p>
			{#if ui.step === 'scan'}
				{#if qr}<div class="qr"><Qr {qr} label="QR code for the new device" size={220} /></div>{/if}
			{:else}
				<b class="code" data-testid="device-code">{ui.link.code}</b>
				{#if app.me}<p>Server: <span class="server">{serverOf(app.me.handle)}</span></p>{/if}
				<button class="btn primary" onclick={() => copy(ui.link!.url)}>{copied === ui.link.url ? 'Copied' : 'Copy link'}</button>
			{/if}
			<p class="waiting" role="status">Waiting for the new device…</p>
		{/if}
	</Steps>
</Dialog>

<style>
	p {
		margin: 0;
	}
	.choices {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}
	.choice {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		padding: 1.25rem 0.5rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		background: var(--bg-main);
		color: var(--text);
		font-weight: 600;
	}
	.choice:hover {
		border-color: var(--accent);
	}
	.code {
		font-size: 1.8rem;
		letter-spacing: 0.08em;
		overflow-wrap: anywhere;
		user-select: all;
	}
	.server {
		overflow-wrap: anywhere;
		user-select: all;
	}
	.qr {
		display: flex;
		justify-content: center;
	}
	.warning {
		color: var(--warn);
		font-size: 0.85rem;
		text-wrap: balance;
	}
	.waiting {
		color: var(--text-faint);
		font-size: 0.85rem;
	}
	.quiet {
		border: 0;
		background: none;
		color: var(--danger);
		font-size: 0.85rem;
	}
	.error {
		color: var(--danger);
	}
</style>
