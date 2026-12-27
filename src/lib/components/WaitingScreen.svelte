<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// The screen of a device nobody approved yet (harmony-chat §4.2.7); the desktop's
	// `view_approval::waiting`, plus the passkey of the key backup.
	import { CONTINUE_POINTS, atRiskLine, spaced } from '../logic/approval';
	import { useApp } from '../state/context';

	const app = useApp();
	const ui = $derived(app.approvalUi);

	/** The first press only shows the warning. */
	async function startFresh() {
		const armed = ui.freshArmed;
		await app.approval.startFresh();
		if (armed && !ui.error) app.devices.freshStarted();
	}
</script>

<main>
	<section class="card" aria-labelledby="waiting-title">
		<h1 id="waiting-title">Waiting for approval</h1>
		<p class="muted">
			To keep your messages private, a device you are already signed in on must approve this one. Open Harmony
			there: it shows "New sign-in" with an Approve button.
		</p>
		{#if ui.ownCode}
			<p class="muted">Your other device asks you to compare this code. Approve there only if it shows the same.</p>
			<p class="code" aria-label="Comparison code" data-code={ui.ownCode}>{spaced(ui.ownCode)}</p>
		{:else}
			<p class="muted">When you press Approve there, a code appears here to compare.</p>
		{/if}

		<h2>No other device?</h2>
		{#if ui.backup?.hasPasskey}
			<p class="muted">Use the passkey you saved for your key backup.</p>
			<div>
				<button class="btn primary" disabled={ui.busy} onclick={() => app.approval.usePasskey()}>Use a passkey</button>
			</div>
		{/if}
		<p class="muted">Enter the recovery code you saved when you turned on the key backup.</p>
		<form
			class="row"
			onsubmit={(e) => {
				e.preventDefault();
				void app.approval.useRecovery();
			}}
		>
			<input
				class="input"
				aria-label="Recovery code"
				placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
				autocomplete="off"
				bind:value={app.approvalUi.recovery}
				oninput={() => (app.approvalUi.error = null)}
			/>
			<button class="btn primary" disabled={ui.busy || !ui.recovery.trim()}>Use recovery code</button>
		</form>
		{#if ui.error}
			<p class="error" role="alert">{ui.error}</p>
		{/if}

		<p class="muted">No device and no recovery code?</p>
		{#if ui.freshArmed}
			<ul class="warn">
				{#each CONTINUE_POINTS as point (point)}
					<li>{point}</li>
				{/each}
			</ul>
			{#if app.devices.atRisk}
				<p class="warn">{atRiskLine(app.devices.revocations)}</p>
			{/if}
		{/if}
		<div>
			<button class="btn danger" disabled={ui.busy} onclick={startFresh}>
				{ui.freshArmed ? 'Yes, continue without them' : 'Continue without old messages'}
			</button>
		</div>
	</section>
</main>

<style>
	main {
		display: grid;
		place-items: center;
		min-height: 100dvh;
		padding: 16px;
		background: var(--bg-main);
	}
	.card {
		display: grid;
		gap: 12px;
		max-width: 620px;
		padding: 28px;
		border-radius: var(--h-radius-lg);
		background: var(--bg-sidebar);
	}
	h1 {
		margin: 0;
		font-family: var(--font-serif, serif);
		font-size: 1.6rem;
	}
	h2 {
		margin: 8px 0 0;
		font-size: 1rem;
	}
	p {
		margin: 0;
	}
	.muted {
		color: var(--text-muted);
	}
	.code {
		font-size: 2rem;
		font-weight: 700;
		letter-spacing: 0.05em;
	}
	.row {
		display: flex;
		gap: 8px;
	}
	.row .input {
		flex: 1;
	}
	.error {
		color: var(--danger);
		font-size: 0.85rem;
	}
	ul {
		margin: 0;
		padding-left: 1.2rem;
	}
	.warn {
		color: var(--warn);
		font-size: 0.85rem;
	}
</style>
