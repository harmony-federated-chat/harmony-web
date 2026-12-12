<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import Dialog from './Dialog.svelte';

	/** "Delete message?" (desktop `Confirm::DeleteMessage`); Shift+click on Delete skips it. */
	const app = useApp();
	let open = $state(false);
	$effect(() => {
		open = app.deleting !== null;
	});
	$effect(() => {
		if (!open && app.deleting) app.cancelDelete();
	});
</script>

<Dialog bind:open title="Delete message?">
	<p>It is deleted for everyone. This can't be undone.</p>
	<p class="tip">Tip: hold Shift while clicking Delete to skip this question.</p>
	<div class="actions">
		<button class="btn" onclick={() => app.cancelDelete()}>Cancel</button>
		<button class="btn danger" onclick={() => app.confirmDelete()}>Delete</button>
	</div>
</Dialog>

<style>
	.tip {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.5rem;
	}
</style>
