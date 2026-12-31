<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import VoiceStage from '../../../../lib/components/VoiceStage.svelte';
	import ChatView from '../../../../lib/components/ChatView.svelte';
	import MenuButton from '../../../../lib/components/MenuButton.svelte';
	import Waiting from '../../../../lib/components/Waiting.svelte';
	import { dmPath } from '../../../../lib/logic/routes';
	import { useApp } from '../../../../lib/state/context';

	const app = useApp();
	const dm = $derived(app.dm(page.params.dm ?? ''));
	// A block takes the conversation with only that person away.
	$effect(() => {
		if (dm && app.dmHidden(dm.id)) void goto('/channels/@me', { replaceState: true });
	});
	// A draft whose first message went out is the real DM now.
	$effect(() => {
		const real = app.draftStarted[page.params.dm ?? ''];
		if (real) void goto(dmPath(real), { replaceState: true });
	});
</script>

{#if dm && page.url.searchParams.has('call')}
	<VoiceStage channel={dm.id} title={app.dmTitle(dm)} back={{ label: 'Back to chat', href: dmPath(dm.id) }} />
{:else if dm}
	{#key dm.id}
		<ChatView conversationId={dm.id} title={app.dmTitle(dm)} peerId={app.dmPeer(dm)?.id} draft={!!dm.draft} />
	{/key}
{:else if app.filling}
	<MenuButton float />
	<Waiting />
{:else}
	<MenuButton float />
	<p class="missing">This conversation does not exist.</p>
{/if}

<style>
	.missing {
		margin: auto;
		color: var(--text-muted);
	}
</style>
