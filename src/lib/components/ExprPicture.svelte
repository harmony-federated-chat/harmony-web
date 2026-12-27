<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The picture of a custom emoji or sticker (desktop `view_expressions::picture`): its label until
	it is loaded, and if there is none. -->
<script lang="ts">
	import type { PictureRef } from '../backend/types';
	import { useApp } from '../state/context';

	/** `lazy`: fetched only once it is scrolled to (the picker has those of every community). */
	let { community, id, source, label, size, lazy = false }: { community?: string; id?: string; source?: PictureRef; label: string; size: number; lazy?: boolean } = $props();
	const app = useApp();
	const ref = $derived(source ?? (community && id ? { community, expression: id } : undefined));
	/** Whether it was on the screen (only asked when `lazy`). */
	let seen = $state(typeof IntersectionObserver === 'undefined');
	const url = $derived(ref && (seen || !lazy) ? app.pictureUrl(ref) : undefined);

	function watch(node: Element) {
		if (!lazy || seen) return;
		const observer = new IntersectionObserver((entries) => {
			if (!entries.some((e) => e.isIntersecting)) return;
			seen = true;
			observer.disconnect();
		});
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}
	/** The URL the browser could not show. */
	let broken = $state<string>();
</script>

{#if url && url !== broken}
	<img src={url} alt={label} width={size} height={size} style:object-fit="contain" onerror={() => (broken = url)} />
{:else}
	<span use:watch class="blank" style:width="{size}px" style:height="{size}px" style:font-size="{Math.max(9, size * 0.35)}px">{label}</span>
{/if}

<style>
	img {
		display: block;
	}
	.blank {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		color: var(--text-faint, var(--text-muted));
	}
</style>
