<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// Instead of the text of a message that waits for its keys: a quiet line for a moment, then
	// what stands there.
	import type { Snippet } from 'svelte';
	import { lineWidth, quietLeft } from '../logic/waiting';

	let { id, children }: { id: string; children: Snippet } = $props();

	let over = $state(0);
	const quiet = $derived.by(() => {
		void over;
		return quietLeft(id) > 0;
	});
	$effect(() => {
		const timer = setTimeout(() => over++, quietLeft(id));
		return () => clearTimeout(timer);
	});
</script>

{#if quiet}
	<span class="wait" role="img" aria-label="Loading message"><span style="width: {lineWidth(id)}%"></span></span>
{:else}
	{@render children()}
{/if}

<style>
	/* As high as a line of text, so that nothing moves when the message arrives. */
	.wait {
		display: flex;
		flex: 1;
		align-items: center;
		width: 100%;
		min-width: 8rem;
		height: 1.5em;
		height: 1lh;
	}
	span span {
		height: 0.7em;
		border-radius: 0.35em;
		background: linear-gradient(90deg, var(--bg-hover) 35%, var(--bg-selected) 50%, var(--bg-hover) 65%) 100% 0 / 300% 100%;
		animation: shimmer 1.8s linear infinite;
	}
	@keyframes shimmer {
		to {
			background-position: 0 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		span span {
			animation: none;
		}
	}
</style>
