<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// Instead of the text of a message that waits for its keys: a quiet word for a moment, then
	// what stands there.
	import type { Snippet } from 'svelte';
	import { quietLeft } from '../logic/waiting';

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
	<span class="wait" role="img" aria-label="Loading message">Harmonizing...</span>
{:else}
	{@render children()}
{/if}

<style>
	/* A line of text, so that nothing moves when the message arrives. */
	.wait {
		color: transparent;
		background: linear-gradient(90deg, var(--text-faint) 35%, var(--text) 50%, var(--text-faint) 65%) 100% 0 / 300% 100%;
		background-clip: text;
		-webkit-background-clip: text;
		animation: shimmer 1.8s linear infinite;
	}
	@keyframes shimmer {
		to {
			background-position: 0 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.wait {
			animation: none;
			color: var(--text-muted);
			background: none;
		}
	}
	@media (forced-colors: active) {
		.wait {
			color: CanvasText;
			background: none;
		}
	}
</style>
