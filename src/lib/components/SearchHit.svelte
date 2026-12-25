<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import { markParts, snippet, whenLabel, type MessageHit } from '../logic/phoneviews';
	import DeviceNote from './DeviceNote.svelte';

	/** A message the search found: who, where, when and the piece of it with the word marked. */
	let { hit, query }: { hit: MessageHit; query: string } = $props();
	const app = useApp();
</script>

<span class="who">{app.hitName(hit.conversationId, hit.message)} · {hit.label} · {whenLabel(hit.message.createdAt, Date.now())}</span>
<span class="piece">{#each markParts(snippet(hit.text, query), query) as p}{#if p.mark}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}</span>
<DeviceNote message={hit.message} />

<style>
	.who {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.piece {
		overflow-wrap: anywhere;
	}
	mark {
		background: none;
		color: inherit;
		font-weight: 700;
		text-decoration: underline;
		text-decoration-color: var(--accent);
		text-decoration-thickness: 2px;
	}
</style>
