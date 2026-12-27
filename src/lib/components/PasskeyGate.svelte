<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// An account without a passkey adds one before anything else. It steps aside for a call, which
	// must stay answerable (and then usable).
	import { untrack } from 'svelte';
	import { useApp } from '../state/context';
	import { initialPasskeyGate, PasskeyGate } from '../logic/passkey-gate';
	import Dialog from './Dialog.svelte';
	import SignOutQuestion from './SignOutQuestion.svelte';

	/** How often the list is asked for while the browser page is open. */
	const AGAIN_MS = 5_000;

	const app = useApp();
	const ui = $state(initialPasskeyGate());
	const gate = new PasskeyGate(app.backend, ui, (url) => void window.open(url, '_blank', 'noopener'));
	/** A device that waits for approval is not asked. */
	const approved = $derived(app.ready && app.approvalUi.state === 'approved');
	const open = $derived(ui.missing && approved && !app.voice.ringing && !app.voice.current);

	$effect(() => {
		if (approved) untrack(() => void gate.check());
	});

	$effect(() => {
		if (!ui.waiting) return;
		const again = () => void gate.recheck();
		const timer = setInterval(again, AGAIN_MS);
		addEventListener('focus', again);
		return () => {
			clearInterval(timer);
			removeEventListener('focus', again);
		};
	});

	let signOut: SignOutQuestion | undefined = $state();
</script>

<Dialog bind:open={() => open, () => {}} title="Add a passkey" locked>
	<div data-passkey-gate>
		<p>Without one you can't sign in again.</p>
		{#if ui.waiting}<p class="muted" role="status">Waiting for your passkey...</p>{/if}
		<div class="choices">
			<button class="btn primary" onclick={() => gate.add()}>Add a passkey</button>
			<button class="btn" disabled={signOut?.busy()} onclick={() => signOut?.ask()}>Sign out</button>
		</div>
	</div>
</Dialog>
{#if open}
	<SignOutQuestion bind:this={signOut} />
{/if}

<style>
	p {
		margin: 0 0 0.75rem;
	}
	.choices {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
</style>
