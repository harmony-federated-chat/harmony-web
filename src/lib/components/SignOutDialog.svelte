<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// "Sign out" at another device (`SignOutFlow`): do you still have it, are these yours, the result.
	import { backupAfterLoss, keyText, reportLabel } from '../logic/signout';
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	/** `note` gets what a plain sign-out has to say. */
	let { note }: { note: (text: string) => void } = $props();

	const app = useApp();
	const flow = $derived(app.devices.signOut);
	const ui = $derived(app.devices.signOutUi);

	const title = $derived(
		ui.step === 'yours' ? 'Are these yours?' : ui.step === 'result' ? 'Signed out' : `Sign out ${ui.target?.device ?? ''}?`
	);
	const when = (ts: number) => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });

	async function just() {
		const said = await flow.justSignOut();
		if (said) note(said);
	}

	let problem = $state<string | null>(null);
	async function newKey() {
		try {
			const said = await app.devices.replaceKey();
			flow.cancel();
			if (said) note(said);
		} catch (e) {
			problem = e instanceof Error ? e.message : String(e);
		}
	}

	function next() {
		const needed = ui.report?.backup === 'needs_new_way';
		flow.cancel();
		if (needed) app.devices.newWay.open();
	}
</script>

<Dialog bind:open={() => ui.step !== 'closed', (open) => !open && flow.cancel()} {title}>
	{#if ui.step === 'ask'}
		<p>Do you still have this device?</p>
		<p class="muted">If it is lost, you may be asked to sign in again, to make sure it is you.</p>
		<div class="choices">
			<button class="btn primary" disabled={ui.busy} onclick={just}>Yes, just sign it out</button>
			<button class="btn danger" disabled={ui.busy} onclick={() => flow.lost(app.sessions)}>
				It is lost, stolen or not mine
			</button>
			<button class="btn" disabled={ui.busy} onclick={() => flow.cancel()}>Cancel</button>
		</div>
	{:else if ui.step === 'yours'}
		<p>These were approved from that device. Tick the ones you know. The ones you don't tick are signed out too.</p>
		<ul>
			{#each ui.yours as y (y.sessionId)}
				<li>
					<label>
						<input type="checkbox" disabled={ui.busy} bind:checked={app.devices.signOutUi.keep[y.sessionId]} />
						<span>
							<strong>{y.name}</strong>
							<span class="muted">Approved {when(y.approvedAt)}</span>
						</span>
					</label>
				</li>
			{/each}
		</ul>
		<p class="muted">You may be asked to sign in again, to make sure it is you.</p>
		<div class="choices">
			<button class="btn danger" disabled={ui.busy} onclick={() => flow.report()}>
				{ui.busy ? 'Working…' : reportLabel(ui.yours, ui.keep)}
			</button>
			<button class="btn" disabled={ui.busy} onclick={() => flow.cancel()}>Cancel</button>
		</div>
	{:else if ui.step === 'result' && ui.report}
		{@const backup = backupAfterLoss(ui.report)}
		{@const key = keyText(ui.report.key, true)}
		<p role="status">
			{ui.report.sessions.length === 1 ? '1 device is' : `${ui.report.sessions.length} devices are`} signed out.
		</p>
		{#if key}<p class="warn">{key}</p>{/if}
		{#if backup.text}<p class:warn={ui.report.backup === 'known' || ui.report.backup === 'unchecked'}>{backup.text}</p>{/if}
		<div class="choices">
			{#if backup.offerNewKey}
				<button class="btn primary" onclick={newKey}>Make a new backup key</button>
			{/if}
			<button class="btn" class:primary={!backup.offerNewKey} onclick={next}>
				{ui.report.backup === 'needs_new_way' ? 'Continue' : 'Done'}
			</button>
		</div>
	{/if}
	{#if ui.error ?? problem}<p class="error" role="alert">{ui.error ?? problem}</p>{/if}
</Dialog>

<style>
	p {
		margin: 0 0 0.75rem;
	}
	.muted {
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.warn,
	.error {
		color: var(--danger);
	}
	.choices {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	ul {
		display: grid;
		gap: 0.5rem;
		margin: 0 0 0.75rem;
		padding: 0;
		list-style: none;
	}
	label {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
	}
	label > span {
		display: flex;
		flex-direction: column;
	}
</style>
