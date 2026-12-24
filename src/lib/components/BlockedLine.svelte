<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { blockedLine, focusShown, showLabel } from '../logic/blocks';

	/** The quiet line in the place of messages from a blocked person. */
	let { count = 1, shows, onshow }: { count?: number; shows: string; onshow: () => void } = $props();

	/** The button goes with the line: the keyboard goes on from the first message it showed. */
	async function show() {
		onshow();
		await tick();
		focusShown(shows);
	}
</script>

<div class="blocked">
	<span>{blockedLine(count)}</span>
	<button class="linklike" aria-label={showLabel(count)} onclick={show}>Show</button>
</div>

<style>
	.blocked {
		display: flex;
		gap: 0.5rem;
		padding: 2px 16px;
		font-size: 0.85em;
		color: var(--text-muted);
	}
</style>
