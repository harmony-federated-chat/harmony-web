<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The "Close community" dialog, of the administration's Communities and Reports. -->
<script lang="ts">
	import type { AdminCommunities } from '../logic/operator.svelte';
	import Dialog from './Dialog.svelte';

	// `done` is told the name once it is closed.
	let { tab, done }: { tab: AdminCommunities; done?: (name: string) => void } = $props();

	async function close() {
		const name = tab.closing?.name;
		if ((await tab.close()) && name) done?.(name);
	}
</script>

<Dialog bind:open={() => !!tab.closing, (v) => { if (!v) tab.closing = null; }} title="Close community">
	{#if tab.closing}
		{@const form = tab.closing}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void close();
			}}
		>
			<strong>{form.name}</strong>
			<p>Nobody can read or write in it until you open it again. Nothing is deleted.</p>
			<label class="field">
				<span>Note (optional)</span>
				<input class="input" aria-label="Note (optional)" bind:value={form.note} autocomplete="off" />
			</label>
			{#if form.error}<p class="error" role="alert">{form.error}</p>{/if}
			<button class="btn close-it" disabled={tab.busy}>{tab.busy ? 'Working...' : 'Close community'}</button>
		</form>
	{/if}
</Dialog>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	form p {
		margin: 0;
	}
	strong {
		overflow-wrap: anywhere;
	}
	.field {
		display: grid;
		gap: 0.25rem;
	}
	.error {
		color: var(--danger);
	}
	.close-it {
		background: var(--danger);
		border-color: var(--danger);
		color: var(--bg-raised);
	}
</style>
