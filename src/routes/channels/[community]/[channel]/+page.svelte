<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { page } from '$app/state';
	import VoiceStage from '../../../../lib/components/VoiceStage.svelte';
	import ChatView from '../../../../lib/components/ChatView.svelte';
	import MenuButton from '../../../../lib/components/MenuButton.svelte';
	import Waiting from '../../../../lib/components/Waiting.svelte';
	import { useApp } from '../../../../lib/state/context';

	const app = useApp();
	const channel = $derived(app.channel(page.params.community ?? '', page.params.channel ?? ''));
	const voiceChannel = $derived(app.structure[page.params.community ?? '']?.voice?.find((c) => c.id === page.params.channel));
</script>

{#if app.arriving(page.params.community ?? '')}
	<MenuButton float />
	<Waiting />
{:else if voiceChannel}
	<VoiceStage channel={voiceChannel.id} title={voiceChannel.name} lockedIn={voiceChannel.private ? voiceChannel.communityId : undefined} />
{:else if channel}
	{#key channel.id}
		<ChatView
			conversationId={channel.id}
			title={channel.name}
			topic={channel.topic}
			communityId={channel.communityId}
		/>
	{/key}
{:else}
	{@const note = app.unreachableNote(page.params.community ?? '')}
	<MenuButton float />
	<div class="missing">
		<p>{note ?? 'This channel does not exist.'}</p>
		<a class="btn" href="/channels/@me">Go to the start page</a>
	</div>
{/if}

<style>
	.missing {
		display: grid;
		justify-items: center;
		margin: auto;
		color: var(--text-muted);
	}
</style>
