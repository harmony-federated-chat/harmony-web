<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import type { VoiceTile } from '../voice/types';
	import Icon from './Icon.svelte';

	const app = useApp();
	const voice = app.voice;
	const byId = $derived(new Map(voice.tiles.map((t) => [t.id, t])));
	const layout = $derived(voice.layout);
	const main = $derived(layout.main ? byId.get(layout.main) : undefined);

	/** Shows a stream in a video element (always muted: the audio plays by its own element). */
	function show(node: HTMLVideoElement, stream: MediaStream | null) {
		node.srcObject = stream;
		void node.play().catch(() => {});
		return {
			update(next: MediaStream | null) {
				if (node.srcObject !== next) node.srcObject = next;
			},
			destroy() {
				node.srcObject = null;
			}
		};
	}

	/** Tells the call how wide the tile is shown and whether it is on screen: a hidden one is
	 * paused at the host (harmony-voice §4.5). */
	function watch(node: HTMLElement, id: string) {
		let seen = false;
		const send = () => voice.report(id, node.clientWidth, seen && !document.hidden);
		const resize = new ResizeObserver(send);
		const see = new IntersectionObserver((entries) => {
			seen = entries.at(-1)?.isIntersecting ?? false;
			send();
		});
		resize.observe(node);
		see.observe(node);
		document.addEventListener('visibilitychange', send);
		return {
			destroy() {
				resize.disconnect();
				see.disconnect();
				document.removeEventListener('visibilitychange', send);
			}
		};
	}

	const label = (t: VoiceTile) => `${app.userName(t.fid)}${t.kind === 'screen' ? ' (screen)' : ''}${t.local ? ' (you)' : ''}`;
</script>

{#snippet tile(t: VoiceTile, big: boolean)}
	<figure class="tile" class:big class:screen={t.kind === 'screen'}>
		<video use:show={t.stream} use:watch={t.id} muted playsinline autoplay></video>
		<button class="icon-btn focus" aria-label={`${voice.focusId === t.id ? 'Unfocus' : 'Focus'} ${label(t)}`} onclick={() => voice.focus(t.id)}>
			<Icon name="screen" size={14} />
		</button>
		<figcaption>{label(t)}{#if voice.isUnverified(t.connectionId)} <span class="unverified" aria-label="not verified">not verified</span>{/if}</figcaption>
	</figure>
{/snippet}

{#if voice.current && voice.tiles.length > 0}
	<section class="view" aria-label="Call video">
		{#if main}
			<!-- A new picture in the big place is a new element: it reports its own size. -->
			<div class="stage">{#key main.id}{@render tile(main, true)}{/key}</div>
		{/if}
		{#if layout.others.length > 0}
			<div class="strip">
				{#each layout.others as id (id)}
					{@const t = byId.get(id)}
					{#if t}{@render tile(t, false)}{/if}
				{/each}
			</div>
		{/if}
	</section>
{/if}

<style>
	.view {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.5rem;
		border-bottom: 1px solid var(--border);
		background: var(--bg-sidebar);
		flex: none;
	}
	.stage {
		display: flex;
		justify-content: center;
	}
	.strip {
		display: flex;
		gap: 0.4rem;
		overflow-x: auto;
	}
	.tile {
		position: relative;
		margin: 0;
		overflow: hidden;
		border-radius: var(--h-radius-sm);
		background: var(--bg-hover);
	}
	.tile:not(.big) {
		width: 160px;
		flex: none;
	}
	.tile.big {
		width: min(100%, 720px);
	}
	video {
		display: block;
		width: 100%;
		max-height: 40vh;
		object-fit: contain;
		background: transparent;
	}
	.unverified {
		color: var(--danger, #e5484d);
		font-weight: 600;
	}
	figcaption {
		position: absolute;
		left: 0.3rem;
		bottom: 0.3rem;
		padding: 0 0.4rem;
		border-radius: var(--h-radius-xs);
		background: var(--bg-raised);
		color: var(--text);
		font-size: 0.75rem;
	}
	.focus {
		position: absolute;
		top: 0.2rem;
		right: 0.2rem;
		opacity: 0;
	}
	.tile:hover .focus,
	.focus:focus-visible {
		opacity: 1;
	}
</style>
