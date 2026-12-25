<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';

	/** Why a call ended. One place for it, whichever page is open, so it is read out once; it is
	 * always there, for a screen reader to notice the line coming. */
	const app = useApp();
	const notice = $derived(app.voice.notice);
</script>

<div role="status">
	{#if notice}
		<p>
			{notice.text}
			<button class="icon-btn small" aria-label="Dismiss" title="Dismiss" onclick={() => app.voice.dismissNotice()}><Icon name="x" size={14} /></button>
		</p>
	{/if}
</div>

<style>
	p {
		margin: 0;
		padding: 0.5rem 0.75rem;
		font-size: 0.85rem;
		color: var(--text-muted);
	}
</style>
