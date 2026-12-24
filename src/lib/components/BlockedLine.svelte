<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { blockedLine } from '../logic/blocks';

	/** The quiet line in the place of messages from a blocked person. */
	let { count = 1, onshow }: { count?: number; onshow: () => void } = $props();
</script>

<div class="blocked">
	<span>{blockedLine(count)}</span>
	<button class="linklike" onclick={onshow}>Show</button>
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
