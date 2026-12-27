<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The emoji of a status, in the line's height: a community's is its picture, `:name:` until it
	is loaded and if there is none. -->
<script lang="ts">
	import { glyph, type StatusEmoji } from '../logic/status';
	import { useApp } from '../state/context';

	let { emoji }: { emoji: StatusEmoji } = $props();
	const app = useApp();
	const ref = $derived(app.statusPictureRef(emoji));
	const url = $derived(ref && app.pictureUrl(ref));
	/** The URL the browser could not show. */
	let broken = $state<string>();
</script>

{#if url && url !== broken}
	<img src={url} alt={glyph(emoji)} title={glyph(emoji)} onerror={() => (broken = url)} />
{:else}{glyph(emoji)}{/if}

<style>
	img {
		display: inline-block;
		width: 1.2em;
		height: 1.2em;
		object-fit: contain;
		vertical-align: -0.25em;
	}
</style>
