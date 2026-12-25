<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// Shown while a confirmation window is open, for every action that asks for one. A modal
	// dialog of its own, so that it lies above the dialog that asked (`logic/confirm.ts`).
	import { confirming } from '../logic/confirm';
	import Dialog from './Dialog.svelte';
</script>

{#if $confirming}
	<Dialog open locked title="Confirm it is you">
		<p role="status">Confirm in the window that just opened.</p>
		<div class="actions">
			<button class="btn" onclick={() => $confirming?.cancel()}>Cancel</button>
			<button class="btn primary" onclick={() => $confirming?.reopen()}>Open it again</button>
		</div>
	</Dialog>
{/if}

<style>
	p {
		margin: 0 0 1rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
