<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The picture of a custom emoji or sticker (desktop `view_expressions::picture`): its label until
	it is loaded. -->
<script lang="ts">
	import { useApp } from '../state/context';

	let { community, id, label, size }: { community: string; id: string; label: string; size: number } = $props();
	const app = useApp();
	const url = $derived(app.pictureUrl({ community, expression: id }));
</script>

{#if url}
	<img src={url} alt={label} width={size} height={size} style:object-fit="contain" />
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
