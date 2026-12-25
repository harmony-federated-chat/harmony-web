<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { extraId, type Lane } from '../logic/lanes';
	import ExtraLane from './ExtraLane.svelte';
	import MemberList from './MemberList.svelte';
	import PinsPanel from './PinsPanel.svelte';
	import ThreadsLane from './ThreadsLane.svelte';

	/** What a lane holds. */
	let {
		lane,
		conversationId,
		communityId,
		onjump
	}: { lane: Lane; conversationId: string; communityId?: string; onjump: (id: string) => void } = $props();
	const extra = $derived(extraId(lane));
</script>

<div class="content">
	{#if lane === 'threads' && communityId}
		<ThreadsLane channelId={conversationId} {communityId} />
	{:else if lane === 'pins'}
		<PinsPanel {conversationId} {onjump} />
	{:else if lane === 'members' && !communityId}
		<MemberList dmId={conversationId} />
	{:else if lane === 'members' && communityId}
		<MemberList {communityId} />
	{:else if extra !== undefined}
		<ExtraLane id={extra} />
	{/if}
</div>

<style>
	.content {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		min-width: 0;
	}
	/* The panels have their own header and width; here they fill the lane. */
	.content :global(.pins > header) {
		display: none;
	}
	.content :global(.pins),
	.content :global(.members) {
		/* On narrow screens the panels position themselves over the chat; in a lane they stay in
		   the lane's flow, below its header. */
		position: static;
		width: 100%;
		border-left: 0;
		box-sizing: border-box;
		flex: 1;
		min-height: 0;
	}
</style>
