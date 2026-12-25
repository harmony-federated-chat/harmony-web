<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { arrangeTiles } from '../logic/voice';
	import { callViewPath, clampPreview, isViewing, previewVisible } from '../logic/voiceview';
	import { useApp } from '../state/context';
	import { show, watch } from '../voice/tile-actions';

	/** While in a call and looking at something else: the share or the speaker, small, over the page.
	 * Drag it; click it to return to the call's view. */
	const app = useApp();
	const voice = app.voice;
	const call = $derived(voice.current);
	const viewPath = $derived(call ? callViewPath(call.channel, app.structure, (id) => !!app.dm(id)) : null);
	const viewing = $derived(isViewing(page.url.pathname, page.url.search, viewPath));
	const show_ = $derived(previewVisible({ inCall: !!call, videoTiles: voice.tiles.length, viewing }));
	const main = $derived.by(() => {
		const id = arrangeTiles(voice.tiles, voice.activeSpeaker, voice.focusId).main;
		return voice.tiles.find((t) => t.id === id);
	});
	const report = (id: string, w: number, v: boolean) => voice.report(id, w, v);

	let el = $state<HTMLElement | null>(null);
	let drag: { dx: number; dy: number; sx: number; sy: number; moved: boolean } | null = null;
	function down(e: PointerEvent) {
		if (!el) return;
		const r = el.getBoundingClientRect();
		drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
		el.setPointerCapture(e.pointerId);
	}
	function move(e: PointerEvent) {
		if (!drag || !el?.offsetParent) return;
		if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
		if (!drag.moved) return;
		const area = (el.offsetParent as HTMLElement).getBoundingClientRect();
		voice.previewPos = clampPreview({ x: e.clientX - area.left - drag.dx, y: e.clientY - area.top - drag.dy }, { w: el.offsetWidth, h: el.offsetHeight }, { w: area.width, h: area.height });
	}
	function up() {
		const wasClick = drag && !drag.moved;
		drag = null;
		if (wasClick && viewPath) void goto(viewPath);
	}
	function key(e: KeyboardEvent) {
		if ((e.key === 'Enter' || e.key === ' ') && viewPath) {
			e.preventDefault();
			void goto(viewPath);
		}
	}
</script>

{#if show_ && main}
	<div
		class="preview"
		bind:this={el}
		role="button"
		tabindex="0"
		aria-label="Return to the call"
		data-testid="voice-preview"
		style:left={voice.previewPos ? `${voice.previewPos.x}px` : undefined}
		style:top={voice.previewPos ? `${voice.previewPos.y}px` : undefined}
		style:right={voice.previewPos ? 'auto' : undefined}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={() => (drag = null)}
		onkeydown={key}
	>
		{#key main.id}<video use:show={main.stream} use:watch={{ id: main.id, report }} muted playsinline autoplay></video>{/key}
		<span class="cap">{call ? app.nameAt(call.channel, main.fid) : ''}{main.kind === 'screen' ? ' (screen)' : ''}</span>
	</div>
{/if}

<style>
	.preview {
		position: absolute;
		top: 3.5rem;
		right: 1rem;
		z-index: 20;
		width: 220px;
		border-radius: var(--h-radius-sm);
		overflow: hidden;
		background: var(--bg-raised);
		box-shadow: var(--shadow);
		cursor: grab;
		touch-action: none;
		user-select: none;
	}
	video {
		display: block;
		width: 100%;
		max-height: 150px;
		object-fit: contain;
		pointer-events: none;
	}
	.cap {
		position: absolute;
		left: 0.25rem;
		bottom: 0.25rem;
		padding: 0 0.3rem;
		border-radius: var(--h-radius-xs);
		background: var(--bg-raised);
		font-size: 0.7rem;
	}
	@media (max-width: 520px) {
		.preview {
			width: 96px;
			top: 3rem;
			right: 0.5rem;
		}
		video {
			max-height: 72px;
		}
		/* The label would cover most of a 96 px picture. */
		.cap {
			display: none;
		}
	}
</style>
