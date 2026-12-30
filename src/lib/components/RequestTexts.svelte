<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import { clockTime, dateAndTime } from '../logic/time';
	import Avatar from './Avatar.svelte';

	/** The texts of an accepted message request, until the messages themselves can be read
	 * (harmony-chat §3.3.1). Unverified: plain text, nothing is loaded from it. */
	let { conversationId }: { conversationId: string } = $props();
	const app = useApp();
	/** A time no date can hold would throw and break the view. */
	const valid = (ms: number) => !Number.isNaN(new Date(ms).getTime());
</script>

{#each app.requestTexts[conversationId] ?? [] as t (t.requestId)}
	{@const author = app.shownAt(conversationId, t.from)}
	<div class="msg">
		<Avatar id={author.seed} name={author.name} size={40} picture={author.picture} />
		<div class="content">
			<div class="head">
				<strong>{author.name}</strong>
				{#if valid(t.sentAt)}
					<time datetime={new Date(t.sentAt).toISOString()} title={dateAndTime(t.sentAt)}>{clockTime(t.sentAt)}</time>
				{/if}
				<small>From the message request</small>
			</div>
			<p>{t.text}</p>
		</div>
	</div>
{/each}

<style>
	.msg {
		display: flex;
		gap: 0.75rem;
		padding: 0.1rem 1rem;
	}
	.content {
		min-width: 0;
		flex: 1;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem;
	}
	strong {
		font-weight: 650;
	}
	time,
	small {
		font-size: 0.72rem;
		color: var(--text-faint);
	}
	p {
		margin: 0;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
</style>
