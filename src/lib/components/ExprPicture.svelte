<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The picture of a custom emoji or sticker (desktop `view_expressions::picture`): its label until
	it is loaded, and if there is none. -->
<script lang="ts">
	import type { PictureRef } from '../backend/types';
	import { useApp } from '../state/context';

	let { community, id, source, label, size }: { community?: string; id?: string; source?: PictureRef; label: string; size: number } = $props();
	const app = useApp();
	const ref = $derived(source ?? (community && id ? { community, expression: id } : undefined));
	const url = $derived(ref && app.pictureUrl(ref));
	/** The URL the browser could not show. */
	let broken = $state<string>();
</script>

{#if url && url !== broken}
	<img src={url} alt={label} width={size} height={size} style:object-fit="contain" onerror={() => (broken = url)} />
{:else}
	<span class="blank" style:width="{size}px" style:height="{size}px" style:font-size="{Math.max(9, size * 0.35)}px">{label}</span>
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
