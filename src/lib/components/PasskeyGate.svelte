<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// An account without a passkey adds one before anything else, and nothing else is offered. It
	// steps aside for a call, which must stay answerable (and then usable), and for a session that
	// ended, whose way to sign in again lies behind it.
	import { untrack } from 'svelte';
	import { useApp } from '../state/context';
	import { PasskeyGate } from '../logic/passkey-gate';
	import Dialog from './Dialog.svelte';

	/** How often it is asked again once the browser page was opened, and otherwise. */
	const AGAIN_MS = 5_000;
	const AGAIN_SLOWLY_MS = 30_000;

	const app = useApp();
	const ui = app.devices.passkeyUi;
	const gate = new PasskeyGate(app.backend, ui, () => {
		// Opened empty first: with `noopener` a blocked tab cannot be told from an opened one.
		const tab = window.open('', '_blank');
		if (!tab) return null;
		tab.opener = null;
		tab.document.body.textContent = 'Opening...';
		// Still ours to use: asking a tab that went to another site throws.
		const empty = () => {
			try {
				return !tab.closed && tab.location.href === 'about:blank';
			} catch {
				return false;
			}
		};
		return {
			go: (url) => {
				if (!empty()) return false;
				// Followed from within the tab, so that no referrer goes with it.
				const link = tab.document.createElement('a');
				link.href = url;
				link.rel = 'noreferrer';
				tab.document.body.append(link);
				link.click();
				return true;
			},
			close: () => {
				if (empty()) tab.close();
			}
		};
	});
	/** A device that waits for approval is not asked. */
	const approved = $derived(app.ready && app.approvalUi.state === 'approved');
	const ended = $derived(!!app.sessionEnded || app.devices.signedOutScreen);
	const open = $derived(ui.missing && approved && !ended && !app.voice.ringing && !app.voice.current);
	const title = $derived(`Add a passkey for @${app.me?.handle.replace(/^@/, '').split('@')[0] ?? ''}`);
	/** Something is still to be found out: about the passkey, or a backup status that did not come. */
	const unsettled = $derived(approved && !ended && (ui.missing || !ui.told || !app.devices.backup));

	$effect(() => {
		if (approved) untrack(() => void gate.check());
	});

	$effect(() => {
		if (!unsettled) return;
		const again = () => {
			void gate.recheck();
			if (!app.devices.backup) void app.devices.retryBackup();
		};
		const timer = setInterval(again, ui.waiting ? AGAIN_MS : AGAIN_SLOWLY_MS);
		addEventListener('focus', again);
		return () => {
			clearInterval(timer);
			removeEventListener('focus', again);
		};
	});
</script>

<Dialog bind:open={() => open, () => {}} {title} locked>
	<div data-passkey-gate>
		<p>Without one you can't sign in again.</p>
		{#if ui.refused}
			<p class="muted" role="status">{ui.refused}</p>
		{:else if ui.blocked}
			<p class="muted" role="status">Your browser did not open the page. Allow pop-ups for this site and try again.</p>
		{:else if ui.waiting}
			<p class="muted" role="status">Waiting for your passkey...</p>
		{/if}
		<button class="btn primary" onclick={() => gate.add()}>Add a passkey</button>
	</div>
</Dialog>

<style>
	p {
		margin: 0 0 0.75rem;
	}
	button {
		width: 100%;
	}
</style>
