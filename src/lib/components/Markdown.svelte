<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<!-- A parsed message (chat spec §2.9.6) as elements, like the desktop's mdview.rs. Nothing here
	becomes markup: text is always text, and links need an http or https target. -->
<script lang="ts">
	import type { MdBlock, MdInline } from '../backend/types';
	import CodeText from './CodeText.svelte';
	import { defaultContext, emojiOnly, numberSpoilers, plainOf, safeUrl, type MdContext } from '../logic/markdown';

	let { blocks, ctx = defaultContext }: { blocks: MdBlock[]; ctx?: MdContext } = $props();

	const spoilers = $derived(numberSpoilers(blocks));
	const big = $derived(emojiOnly(blocks));
	/** The spoilers that were clicked. */
	let revealed = $state<number[]>([]);
	/** Emoji pictures the browser could not show. */
	let broken = $state<string[]>([]);

	function reveal(n: MdInline) {
		const i = spoilers.get(n);
		if (i !== undefined && !revealed.includes(i)) revealed.push(i);
	}

	function copy(text: string) {
		void navigator.clipboard?.writeText(text);
	}
</script>

{#snippet inlines(nodes: MdInline[], hidden: boolean)}
	{#each nodes as n}
		{#if n.t === 'text'}{n.v}
		{:else if n.t === 'br'}<br />
		{:else if n.t === 'em'}<em>{@render inlines(n.c, hidden)}</em>
		{:else if n.t === 'strong'}<strong>{@render inlines(n.c, hidden)}</strong>
		{:else if n.t === 'underline'}<u>{@render inlines(n.c, hidden)}</u>
		{:else if n.t === 'strike'}<s>{@render inlines(n.c, hidden)}</s>
		{:else if n.t === 'spoiler'}
			{#if hidden}{@render inlines(n.c, true)}
			{:else if revealed.includes(spoilers.get(n) ?? -1)}<span class="spoiler revealed">{@render inlines(n.c, false)}</span>
			{:else}<button type="button" class="spoiler hidden" aria-label="Spoiler, press to reveal" onclick={() => reveal(n)}><span aria-hidden="true">{@render inlines(n.c, true)}</span></button>{/if}
		{:else if n.t === 'code'}{#if hidden}{n.v}{:else}<code class="inline">{n.v}</code>{/if}
		{:else if n.t === 'link'}
			{#if hidden}{@render inlines(n.c, true)}
			{:else}
				{@const href = safeUrl(n.url)}
				{#if href}<a {href} target="_blank" rel="noopener noreferrer nofollow">{@render inlines(n.c, false)}</a>{:else}{@render inlines(n.c, false)}{/if}
				<!-- The target is shown next to the label, never hidden (§2.9.6.5). -->
				{#if plainOf(n.c) !== n.url}<span class="target"> ({n.url})</span>{/if}
			{/if}
		{:else if n.t === 'mention'}
			{#if hidden}@{ctx.userName(n.fid)}{:else}<span class={['chip', ctx.isMe(n.fid) && 'strong']}>@{ctx.userName(n.fid)}</span>{/if}
		{:else if n.t === 'everyone'}
			{#if hidden}@everyone{:else}<span class="chip strong">@everyone</span>{/if}
		{:else if n.t === 'role'}
			{@const name = ctx.roleName(n.id)}
			{@const color = ctx.roleColor(n.id)}
			{#if hidden}@{name ?? 'deleted-role'}{:else}<span class="chip role" style:--role={color}>@{name ?? 'deleted-role'}</span>{/if}
		{:else if n.t === 'channel'}
			{@const name = ctx.channelName(n.id)}
			{#if hidden}#{name ?? 'unknown'}{:else if name === undefined}<span class="chip">#unknown</span>{:else}<button type="button" class="chip channel" onclick={(e) => ctx.openChannel(n.id, e)} onauxclick={(e) => e.button === 1 && ctx.openChannel(n.id, e)}>#{name}</button>{/if}
		{:else if n.t === 'emoji'}
			<!-- Without a picture it stays `:name:`. -->
			{@const e = hidden ? undefined : ctx.emoji(n.id)}
			{#if !e || (e.url && broken.includes(e.url))}:{n.name}:{:else if e.url}<img class="custom-emoji" src={e.url} alt=":{n.name}:" title=":{n.name}:" onerror={() => broken.push(e.url!)} />{:else}<span class="emoji-blank"></span>{/if}
		{/if}
	{/each}
{/snippet}

{#snippet blockList(bs: MdBlock[])}
	{#each bs as b}
		{#if b.t === 'paragraph'}<p>{@render inlines(b.c, false)}</p>
		{:else if b.t === 'heading'}<svelte:element this={`h${Math.min(Math.max(b.level, 1), 6)}`}>{@render inlines(b.c, false)}</svelte:element>
		{:else if b.t === 'quote'}<blockquote>{@render blockList(b.c)}</blockquote>
		{:else if b.t === 'code_block'}
			<div class="code">
				<div class="code-head">
					<span>{b.lang ?? 'code'}</span>
					<button type="button" onclick={() => copy(b.text)}>Copy</button>
				</div>
				<pre><code><CodeText lang={b.lang} text={b.text} /></code></pre>
			</div>
		{:else if b.t === 'list'}
			{#snippet items()}
				{#each b.items as it}
					<li>{@render inlines(it.c, false)}{@render blockList(it.sub)}</li>
				{/each}
			{/snippet}
			{#if b.ordered}<ol start={b.start}>{@render items()}</ol>{:else}<ul>{@render items()}</ul>{/if}
		{/if}
	{/each}
{/snippet}

<div class={['md', big && 'big']}>{@render blockList(blocks)}</div>

<style>
	.md {
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.md.big {
		font-size: 2.4em;
		line-height: 1.2;
	}
	.md :global(p),
	.md :global(blockquote),
	.md :global(ul),
	.md :global(ol),
	.md :global(h1),
	.md :global(h2),
	.md :global(h3),
	.md :global(h4),
	.md :global(h5),
	.md :global(h6) {
		margin: 0 0 4px;
		white-space: pre-wrap;
	}
	.md :global(h1) {
		font-size: 1.6em;
	}
	.md :global(h2) {
		font-size: 1.35em;
	}
	.md :global(h3),
	.md :global(h4),
	.md :global(h5),
	.md :global(h6) {
		font-size: 1.15em;
	}
	.md :global(blockquote) {
		padding-left: 14px;
		border-left: 3px solid color-mix(in srgb, var(--accent, currentColor) 80%, transparent);
	}
	.md :global(ul),
	.md :global(ol) {
		padding-left: 26px;
	}
	.md :global(li) {
		white-space: pre-wrap;
	}
	.md :global(a) {
		color: var(--accent, inherit);
		text-decoration: underline;
	}
	.target {
		color: var(--text-muted, inherit);
		text-decoration: underline;
	}
	code.inline {
		font-family: var(--mono, monospace);
		background: var(--bg-code);
		border-radius: var(--h-radius-xs);
		padding: 0 3px;
	}
	.chip {
		color: var(--accent, inherit);
		background: color-mix(in srgb, var(--accent, currentColor) 20%, transparent);
		border-radius: var(--h-radius-xs);
		padding: 0 2px;
	}
	.chip.strong {
		color: var(--text, inherit);
		background: color-mix(in srgb, var(--accent, currentColor) 45%, transparent);
	}
	.chip.role {
		color: var(--role, var(--accent, inherit));
		background: color-mix(in srgb, var(--role, var(--accent, currentColor)) 20%, transparent);
	}
	button.chip {
		font: inherit;
		border: 0;
		cursor: pointer;
	}
	button.chip:hover {
		text-decoration: underline;
	}
	.spoiler.hidden {
		all: unset;
		cursor: pointer;
		border-radius: var(--h-radius-xs);
		background: var(--bg-selected);
		color: transparent;
		user-select: none;
	}
	.spoiler.hidden:focus-visible {
		outline: 2px solid var(--accent, currentColor);
	}
	.spoiler.revealed {
		background: color-mix(in srgb, var(--bg-selected) 60%, transparent);
		border-radius: var(--h-radius-xs);
	}
	.custom-emoji,
	.emoji-blank {
		display: inline-block;
		width: 1.4em;
		height: 1.4em;
		vertical-align: middle;
		object-fit: contain;
	}
	.md.big .custom-emoji,
	.md.big .emoji-blank {
		width: 1.2em;
		height: 1.2em;
	}
	.code {
		margin: 2px 0;
		padding: 6px 10px 8px;
		border-radius: var(--h-radius-sm);
		background: var(--bg-code);
		white-space: normal;
	}
	.code-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 11px;
		color: var(--text-faint, inherit);
	}
	.code-head button {
		font-size: 11px;
		padding: 1px 8px;
		cursor: pointer;
	}
	pre {
		margin: 4px 0 0;
		overflow-x: auto;
		font-family: var(--mono, monospace);
		font-size: 0.93em;
		white-space: pre;
	}
</style>
