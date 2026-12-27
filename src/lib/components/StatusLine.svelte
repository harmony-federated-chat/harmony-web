<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- The line under a name: the status's emoji and text. -->
<script lang="ts">
	import { useApp } from '../state/context';
	import StatusEmojiView from './StatusEmoji.svelte';

	/** `fallback`: the text where no status is known. */
	let { userId, fallback }: { userId: string; fallback?: string | undefined } = $props();
	const app = useApp();
	const parts = $derived(app.statusPartsOf(userId));
</script>

{#if parts}{#if parts.emoji}<StatusEmojiView emoji={parts.emoji} />{' '}{/if}{parts.text}{:else}{fallback}{/if}
