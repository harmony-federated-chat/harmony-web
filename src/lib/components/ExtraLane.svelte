<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import { extraLane } from '../logic/lanes';
	import Composer from './Composer.svelte';
	import Timeline from './Timeline.svelte';
	import Waiting from './Waiting.svelte';

	/** Another conversation beside the main chat (desktop `view_extras.rs`): its timeline and
	 * its own composer. The header (switch channel, Open as main chat, fold, close) is the lane's. */
	let { id }: { id: number } = $props();
	const app = useApp();
	const x = $derived(app.lanes.extras.get(id));
	const place = $derived(x?.place);
	/** Its community is still loading: nothing is asked for yet. */
	const coming = $derived(!!place?.community && app.arriving(place.community) && !app.channel(place.community, place.channel));
	const conversationId = $derived(coming ? '' : (place?.channel ?? ''));
	const title = $derived(app.lanes.titleOf(id));

	// A conversation with a person who is now blocked goes.
	$effect(() => {
		if (app.dmHidden(conversationId)) app.lanes.close(extraLane(id));
	});
	// While the lane shows it, the conversation loads and counts as read.
	$effect(() => {
		const c = conversationId;
		if (!c) return;
		return app.watch(c);
	});
	const note = $derived.by(() => {
		if (!place?.community) return null;
		return app.threads.canPostIn(place.channel) ? null : 'Only members with permission to post announcements can write here. You can still react and discuss in threads.';
	});
</script>

{#if coming}
	<Waiting />
{:else if place}
	<div class="extra" data-extra={id} data-pane>
		<Timeline {conversationId} {title} />
		{#if note}
			<p class="note">{note}</p>
		{:else}
			<Composer {conversationId} placeholder={place.community ? `Message #${title}` : `Message ${title}`} />
		{/if}
	</div>
{/if}

<style>
	.extra {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
		min-width: 0;
	}
	.note {
		margin: 0.6rem;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
</style>
