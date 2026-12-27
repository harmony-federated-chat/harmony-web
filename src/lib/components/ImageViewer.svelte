<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { Attachment } from '../backend/types';
	import { useApp } from '../state/context';
	import { MAX_SCALE, ZOOM_STEP, clampView, covers, fitView, panView, toggleView, zoomAt, type Point, type View } from '../logic/zoom';
	import Icon from './Icon.svelte';

	/** The picture over the dimmed window, with zoom and Save (desktop `view/dialog/viewer.rs`). */
	let { attachment, conversationId, onclose }: { attachment: Attachment; conversationId: string; onclose: () => void } = $props();
	const app = useApp();
	const preview = $derived(app.preview(attachment.id));
	const save = $derived(app.saveState(attachment.id));
	let el: HTMLDialogElement | undefined = $state();
	let stage: HTMLDivElement | undefined = $state();

	/** Dimmed space kept around a fitted picture, so there is somewhere to press. */
	const MARGIN = 16;
	let boxWidth = $state(0);
	let boxHeight = $state(0);
	const box = $derived({ width: boxWidth, height: boxHeight });
	/** The picture's own pixels, known once it has loaded. */
	let picture = $state<{ width: number; height: number } | null>(null);
	/** Null is fitted, which follows the window's size. */
	let zoomed = $state<View | null>(null);
	const fit = $derived(picture ? fitView(picture, box, MARGIN) : null);
	const view = $derived(picture && zoomed ? clampView(zoomed, picture, box, MARGIN) : fit);

	$effect(() => {
		if (el && !el.open) el.showModal();
		if (!preview) app.showImage(conversationId, attachment);
	});

	/**
	 * Through the dialog, so focus goes back to where it was. The page is told at once: the dialog's own
	 * event comes later, when the picture may have been opened again.
	 */
	let closed = false;
	function close() {
		if (closed) return;
		closed = true;
		el?.close();
		onclose();
	}
	function cancel(e: Event) {
		e.preventDefault();
		close();
	}

	function set(to: View) {
		zoomed = fit && to.scale <= fit.scale * 1.001 ? null : to;
	}
	function zoom(factor: number, at: Point = { x: 0, y: 0 }) {
		if (picture && view) set(zoomAt(view, view.scale * factor, at, picture, box, MARGIN));
	}
	function pan(dx: number, dy: number) {
		if (picture && view) set(panView(view, dx, dy, picture, box, MARGIN));
	}

	/** From the middle of the stage. */
	function point(e: MouseEvent): Point {
		const r = stage!.getBoundingClientRect();
		return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
	}
	const onPicture = (at: Point) => !!(picture && view && covers(view, picture, at));

	const pointers = new Map<number, Point>();
	/** What the fingers (or the mouse) have done since the first of them went down. */
	let gesture = { start: { x: 0, y: 0 }, outside: false, moved: false, several: false };
	let lastTap: { time: number; at: Point } | null = null;
	let closing = false;
	let dragging = $state(false);
	const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
	const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

	function down(e: PointerEvent) {
		if (e.button !== 0) return;
		const at = point(e);
		closing = false;
		if (!pointers.size) gesture = { start: at, outside: !onPicture(at), moved: false, several: false };
		else gesture.several = true;
		pointers.set(e.pointerId, at);
		stage!.setPointerCapture(e.pointerId);
	}
	function move(e: PointerEvent) {
		const was = pointers.get(e.pointerId);
		if (!was) return;
		const at = point(e);
		if (pointers.size === 1) {
			if (!gesture.moved && apart(at, gesture.start) > (e.pointerType === 'mouse' ? 4 : 10)) {
				gesture.moved = true;
				pan(at.x - gesture.start.x, at.y - gesture.start.y);
			} else if (gesture.moved) pan(at.x - was.x, at.y - was.y);
			dragging = gesture.moved;
			// Until it counts as a drag, the start stays what the distance is measured from.
			pointers.set(e.pointerId, at);
			return;
		}
		const other = [...pointers].find(([id]) => id !== e.pointerId)![1];
		const from = middle(was, other);
		const to = middle(at, other);
		if (apart(was, other) > 0) zoom(apart(at, other) / apart(was, other), from);
		pan(to.x - from.x, to.y - from.y);
		pointers.set(e.pointerId, at);
	}
	function up(e: PointerEvent) {
		if (!pointers.delete(e.pointerId)) return;
		dragging = false;
		if (pointers.size || gesture.moved || gesture.several || e.type === 'pointercancel') return;
		const at = point(e);
		if (gesture.outside) {
			// Closed on the click, or that would land on what is beneath.
			closing = !onPicture(at);
		} else if (lastTap && e.timeStamp - lastTap.time < 350 && apart(at, lastTap.at) < 30) {
			lastTap = null;
			if (picture && view) set(toggleView(view, at, picture, box, MARGIN));
		} else lastTap = { time: e.timeStamp, at };
	}
	function click() {
		if (closing) close();
	}

	function key(e: KeyboardEvent) {
		// The app's own shortcuts are behind the viewer.
		e.stopPropagation();
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		const step = 60;
		if (e.key === '+' || e.key === '=') zoom(ZOOM_STEP);
		else if (e.key === '-') zoom(1 / ZOOM_STEP);
		else if (e.key === '0') zoomed = null;
		else if (e.key === 'ArrowLeft') pan(step, 0);
		else if (e.key === 'ArrowRight') pan(-step, 0);
		else if (e.key === 'ArrowUp') pan(0, step);
		else if (e.key === 'ArrowDown') pan(0, -step);
		else return;
		e.preventDefault();
	}

	/** What must not reach the page behind: its scrolling, its zoom and its swipes. */
	function keepHere(node: HTMLDialogElement) {
		const wheel = (e: WheelEvent) => {
			e.preventDefault();
			// A trackpad pinch comes as a wheel with Ctrl and small steps.
			const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
			zoom(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.002)), point(e));
		};
		const stop = (e: Event) => e.stopPropagation();
		const prevent = (e: Event) => e.preventDefault();
		node.addEventListener('wheel', wheel, { passive: false });
		node.addEventListener('gesturestart', prevent);
		for (const t of ['touchstart', 'touchend', 'touchcancel']) node.addEventListener(t, stop, { passive: true });
		return {
			destroy() {
				node.removeEventListener('wheel', wheel);
				node.removeEventListener('gesturestart', prevent);
				for (const t of ['touchstart', 'touchend', 'touchcancel']) node.removeEventListener(t, stop);
			}
		};
	}
</script>

<dialog bind:this={el} use:keepHere oncancel={cancel} onclose={close} onkeydown={key} aria-label={attachment.name}>
	<header>
		<h2 title={attachment.name}>{attachment.name}</h2>
		{#if save?.kind === 'saving'}<small role="status">Downloading...</small>{/if}
		{#if save?.kind === 'saved'}<small role="status">Saved</small>{/if}
		{#if save?.kind === 'failed'}<span class="err" role="alert">{save.error}</span>{/if}
		<!-- Never `disabled` or gone while it has the focus: the keys would stop reaching the dialog. -->
		<button class="btn" aria-disabled={save?.kind === 'saving'} onclick={() => app.saveFile(conversationId, attachment)}>Save</button>
		<div class="zoom">
			<button class="icon-btn" aria-label="Zoom out" title="Zoom out" aria-disabled={!view || !zoomed} onclick={() => zoom(1 / ZOOM_STEP)}>&minus;</button>
			<button class="percent" aria-label="{view ? Math.round(view.scale * 100) : 100}%, fit to window" title="Fit to window" onclick={() => (zoomed = null)}>{view ? Math.round(view.scale * 100) : 100}%</button>
			<button class="icon-btn" aria-label="Zoom in" title="Zoom in" aria-disabled={!view || view.scale >= MAX_SCALE} onclick={() => zoom(ZOOM_STEP)}>+</button>
			<!-- svelte-ignore a11y_autofocus -->
			<button class="icon-btn" aria-label="Close" title="Close" autofocus onclick={close}><Icon name="x" /></button>
		</div>
	</header>
	<!-- The keys for all of this are on the dialog. -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="stage" class:dragging bind:this={stage} bind:clientWidth={boxWidth} bind:clientHeight={boxHeight} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onclick={click}>
		{#if preview?.kind === 'ready'}
			<img
				src={preview.url}
				alt={attachment.name}
				draggable="false"
				onload={(e) => {
					const img = e.currentTarget as HTMLImageElement;
					// An SVG may have no size of its own.
					picture = { width: img.naturalWidth || boxWidth, height: img.naturalHeight || boxHeight };
				}}
				class:unmeasured={!view}
				style:width={picture && view && `${picture.width * view.scale}px`}
				style:height={picture && view && `${picture.height * view.scale}px`}
				style:left={picture && view && `${boxWidth / 2 + view.x - (picture.width * view.scale) / 2}px`}
				style:top={picture && view && `${boxHeight / 2 + view.y - (picture.height * view.scale) / 2}px`}
			/>
		{:else if preview?.kind === 'failed'}
			<p class="note err">Could not load the picture: {preview.error}</p>
		{:else}
			<p class="note">Loading...</p>
		{/if}
	</div>
</dialog>

<style>
	dialog {
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		max-height: none;
		margin: 0;
		border: 0;
		padding: 0;
		overflow: hidden;
		background: var(--scrim);
		color: var(--text);
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.4rem;
		padding: max(0.35rem, env(safe-area-inset-top)) 0.5rem 0.35rem;
		background: var(--bg-raised);
	}
	h2 {
		flex: 1 1 6rem;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: 1rem;
	}
	.zoom {
		display: flex;
		align-items: center;
	}
	.zoom .icon-btn {
		font-size: 1.25rem;
	}
	.percent {
		min-width: 3.6rem;
		min-height: 2rem;
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	header button[aria-disabled='true'] {
		opacity: 0.4;
		cursor: default;
	}
	.stage {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.dragging {
		cursor: grabbing;
	}
	img {
		position: absolute;
		max-width: none;
		max-height: none;
	}
	.unmeasured {
		visibility: hidden;
	}
	.note {
		text-align: center;
	}
	.err {
		color: var(--danger);
	}
</style>
