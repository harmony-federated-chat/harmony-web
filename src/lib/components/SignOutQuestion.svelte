<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// Signing out this device, with what is asked first when something would be lost. `ask` starts it.
	import { goto } from '$app/navigation';
	import { useApp } from '../state/context';
	import { logoutWords, type LogoutRisk } from '../logic/wayout';
	import Dialog from './Dialog.svelte';

	let {
		onbackup,
		oncode = () => void app.devices.newWay.makeInSettings()
	}: {
		/** Goes to the key backup; without it that is not offered. */
		onbackup?: () => void;
		/** "Make a recovery code". */
		oncode?: () => void;
	} = $props();

	const app = useApp();

	/** Asked first while a signed-out device's key still counts: signing out ends the trying. */
	let confirmOwn = $state(false);
	/** The question before logging out would, or may, lose the messages. */
	let lossAsk = $state<Exclude<LogoutRisk, 'none'> | null>(null);
	let checking = $state(false);
	const lossWords = $derived(lossAsk ? logoutWords(lossAsk) : null);

	/** Whether it is still finding out what would be lost. */
	export function busy(): boolean {
		return checking;
	}

	export async function ask() {
		if (app.devices.pending.length > 0 && !confirmOwn) {
			confirmOwn = true;
			return;
		}
		confirmOwn = false;
		if (checking) return;
		checking = true;
		let risk: LogoutRisk;
		try {
			risk = await app.logoutRisk();
		} finally {
			checking = false;
		}
		if (risk !== 'none') {
			lossAsk = risk;
			return;
		}
		await now();
	}

	async function now() {
		lossAsk = null;
		await app.logout();
		await goto('/login');
	}

	function then(next: () => void) {
		lossAsk = null;
		next();
	}
</script>

<Dialog bind:open={confirmOwn} title="Sign out now?">
	<p>
		A device you signed out still has a key that counts, and this device is still trying to take it away. If you
		sign out now, that stops. You can wait a moment, or approve another device first: it looks for such keys too.
	</p>
	<div class="row end">
		<button class="btn" onclick={() => (confirmOwn = false)}>Cancel</button>
		<button class="btn danger" onclick={ask}>Sign out anyway</button>
	</div>
</Dialog>
<Dialog bind:open={() => !!lossAsk, (v) => { if (!v) lossAsk = null; }} title={lossWords?.title ?? 'Sign out?'}>
	<p>{lossWords?.body}</p>
	<div class="row end">
		<button class="btn" onclick={() => (lossAsk = null)}>Cancel</button>
		<button class="btn danger" onclick={now}>Sign out anyway</button>
		{#if lossAsk === 'unopened'}
			{#if onbackup}
				<button class="btn primary" onclick={() => then(onbackup)}>Open the backup</button>
			{/if}
		{:else if lossAsk !== 'unsaved'}
			<button class="btn primary" onclick={() => then(oncode)}>Make a recovery code</button>
		{/if}
	</div>
</Dialog>

<style>
	p {
		margin: 0 0 0.75rem;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.row.end {
		justify-content: flex-end;
	}
</style>
