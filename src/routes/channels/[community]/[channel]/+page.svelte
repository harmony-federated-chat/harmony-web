<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { page } from '$app/state';
	import ChatView from '../../../../lib/components/ChatView.svelte';
	import { useApp } from '../../../../lib/state/context';

	const app = useApp();
	const channel = $derived(app.channel(page.params.community ?? '', page.params.channel ?? ''));
</script>

{#if channel}
	{#key channel.id}
		<ChatView
			conversationId={channel.id}
			title={channel.name}
			topic={channel.topic}
			communityId={channel.communityId}
		/>
	{/key}
{:else}
	<p class="missing">This channel does not exist.</p>
{/if}

<style>
	.missing {
		margin: auto;
		color: var(--text-muted);
	}
</style>
