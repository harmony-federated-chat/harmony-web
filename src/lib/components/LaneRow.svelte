<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import { extraId, STRIP, defaultWidth, type Ctx, type Lane } from '../logic/lanes';
	import { addable, plusDot } from '../logic/lanes';
	import Icon from './Icon.svelte';
	import LaneContent from './LaneContent.svelte';

	/** The lanes beside the conversation (desktop `view_lanes.rs`): pinned messages and the thread
	 * list on the left, then the extra chats, the member list always rightmost; a lane folds to a
	 * strip, its left edge is dragged to resize it and a double click on it resets the width. The
	 * "+" at the end adds a lane or opens a conversation beside. */
	let {
		conversationId,
		communityId,
		ctx,
		onjump
	}: { conversationId: string; communityId?: string; ctx: Ctx; onjump: (id: string) => void } = $props();
	const app = useApp();
	const lanes = app.lanes;

	const LABELS: Record<string, string> = { threads: 'Threads', pins: 'Pinned messages', members: 'Members' };
	const labelOf = (lane: Lane) => {
		const id = extraId(lane);
		return id !== undefined ? lanes.titleOf(id) || 'Chat' : LABELS[lane];
	};

	const canAdd = $derived(addable(lanes.lanes, ctx));
	const unreadThreads = $derived(app.threads.list.unreadIn(conversationId));
	const dot = $derived(plusDot(lanes.lanes, ctx, unreadThreads));
	const beside = $derived(lanes.besideDms());
	let plusOpen = $state(false);

	let dragging: ReturnType<typeof lanes.press> | null = null;
	function press(e: PointerEvent, lane: Lane) {
		if (e.button !== 0) return;
		e.preventDefault();
		dragging = lanes.press(lane, e.clientX);
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function move(e: PointerEvent) {
		if (dragging) lanes.dragTo(dragging, e.clientX);
	}
	function release() {
		dragging = null;
	}

	const isPrivate = (id: number) => {
		const p = lanes.extras.get(id)?.place;
		return !!p?.community && !!app.channel(p.community, p.channel)?.private;
	};
	const dmTitle = (id: string) => {
		const dm = app.dm(id);
		return dm ? app.dmTitle(dm) : id;
	};
	const sameCommunity = $derived(
		(lane: Lane) => {
			const id = extraId(lane);
			const p = id !== undefined ? lanes.extras.get(id)?.place : undefined;
			return p?.community ? (app.structure[p.community]?.channels ?? []) : [];
		}
	);
</script>

<div class="row">
	{#each lanes.placed as p (p.lane)}
		{@const id = extraId(p.lane)}
		{@const flashing = id !== undefined && lanes.flash?.id === id}
		<section
			class="lane"
			class:strip={p.collapsed}
			class:flash={flashing}
			style:width="{p.collapsed ? STRIP : lanes.lanes.width(p.lane)}px"
			aria-label={labelOf(p.lane)}
		>
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="grip"
				title="Drag to resize, double click to reset"
				onpointerdown={(e) => press(e, p.lane)}
				onpointermove={move}
				onpointerup={release}
				onpointercancel={release}
				ondblclick={() => lanes.resetWidth(p.lane)}
			></div>
			{#if p.collapsed}
				<button class="fold" aria-label="Show {labelOf(p.lane)}" title="Show {labelOf(p.lane)}" onclick={() => lanes.open(p.lane)}>
					<span class="vlabel">{labelOf(p.lane)}</span>
					{#if p.lane === 'threads' && unreadThreads > 0}<span class="dot"></span>{/if}
				</button>
				{#if id !== undefined}
					<button class="icon-btn x" aria-label="Hide {labelOf(p.lane)}" onclick={() => lanes.close(p.lane)}><Icon name="x" size={14} /></button>
				{/if}
			{:else}
				{#if id !== undefined}
					<header>
						<div class="switch">
							<button class="title" aria-haspopup="menu" aria-expanded={lanes.menu === id} onclick={() => (lanes.menu = lanes.menu === id ? null : id)} disabled={sameCommunity(p.lane).length === 0}>
								{labelOf(p.lane)}{#if isPrivate(id)}<span class="private" role="img" aria-label="Private channel" title="Private channel"><Icon name="lock" size={14} /></span>{/if}{#if sameCommunity(p.lane).length}<Icon name="chevron" size={12} />{/if}
							</button>
							{#if lanes.menu === id}
								<ul class="menu" role="menu">
									{#each sameCommunity(p.lane) as ch (ch.id)}
										<li><button role="menuitem" onclick={() => lanes.switchExtra(id, ch.id)}># {ch.name}</button></li>
									{/each}
								</ul>
							{/if}
						</div>
						<button class="icon-btn" aria-label="Open as main chat" title="Open as main chat" onclick={() => lanes.makeMain(id)}><Icon name="expand" size={16} /></button>
						<button class="icon-btn" aria-label="Fold {labelOf(p.lane)}" onclick={() => lanes.collapse(p.lane)}><Icon name="right" size={16} /></button>
						<button class="icon-btn" aria-label="Hide {labelOf(p.lane)}" onclick={() => lanes.close(p.lane)}><Icon name="x" size={16} /></button>
					</header>
				{:else}
					<header>
						<h2>{labelOf(p.lane)}</h2>
						<button class="icon-btn" aria-label="Fold {labelOf(p.lane)}" onclick={() => lanes.collapse(p.lane)}><Icon name="right" size={16} /></button>
						<button class="icon-btn" aria-label="Hide {labelOf(p.lane)}" onclick={() => lanes.close(p.lane)}><Icon name="x" size={16} /></button>
					</header>
				{/if}
				<LaneContent lane={p.lane} {conversationId} {communityId} {onjump} />
			{/if}
		</section>
	{/each}
	{#if canAdd.length || beside.length}
		<div class="plus">
			<button class="icon-btn" aria-label="Add a panel or a conversation beside" aria-haspopup="menu" aria-expanded={plusOpen} title="Add a panel or a conversation beside" onclick={() => (plusOpen = !plusOpen)}>
				<Icon name="plus" size={18} />
				{#if dot}<span class="dot badge"></span>{/if}
			</button>
			{#if plusOpen}
				<ul class="menu" role="menu">
					{#each canAdd as lane (lane)}
						<li>
							<button role="menuitem" onclick={() => { plusOpen = false; lanes.open(lane); }}>
								{labelOf(lane)}{#if lane === 'threads' && unreadThreads > 0} <span class="dot"></span>{/if}
							</button>
						</li>
					{/each}
					{#if beside.length}
						<li class="sep" role="presentation">Open beside</li>
						{#each beside as d (d)}
							<li><button role="menuitem" onclick={() => { plusOpen = false; lanes.openPlace({ community: null, channel: d }, 'beside'); }}>{dmTitle(d)}</button></li>
						{/each}
					{/if}
				</ul>
			{/if}
		</div>
	{/if}
</div>

<style>
	.row {
		display: flex;
		flex: none;
		min-height: 0;
	}
	.lane {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: none;
		min-height: 0;
		background: var(--bg-main);
		border-left: 1px solid var(--border);
	}
	.lane.strip {
		background: var(--bg-sidebar);
	}
	.lane.flash {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.grip {
		position: absolute;
		left: -3px;
		top: 0;
		bottom: 0;
		width: 6px;
		cursor: col-resize;
		z-index: 5;
		touch-action: none;
	}
	.grip:hover {
		background: var(--accent-soft);
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		height: 52px;
		padding: 0 0.5rem 0 0.75rem;
		flex: none;
		border-bottom: 1px solid var(--border);
	}
	h2 {
		flex: 1;
		margin: 0;
		font-size: 1rem;
	}
	.switch {
		position: relative;
		flex: 1;
		min-width: 0;
	}
	.title {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		max-width: 100%;
		border: 0;
		background: none;
		color: var(--text);
		font: inherit;
		font-size: 1rem;
		font-weight: 600;
		cursor: pointer;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.title:disabled {
		cursor: default;
	}
	.fold {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
		padding: 0.75rem 0;
		border: 0;
		background: none;
		color: var(--text-muted);
		cursor: pointer;
	}
	.fold:hover {
		background: var(--bg-hover);
	}
	.vlabel {
		writing-mode: vertical-rl;
		font-size: 0.85rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-height: 70vh;
	}
	.x {
		align-self: center;
		margin-bottom: 0.4rem;
	}
	.menu {
		position: absolute;
		z-index: 30;
		top: 100%;
		left: 0;
		min-width: 11rem;
		max-height: 18rem;
		overflow-y: auto;
		margin: 0;
		padding: 0.3rem;
		list-style: none;
		background: var(--bg-raised);
		border: 1px solid var(--border);
		border-radius: var(--h-radius-md);
		box-shadow: var(--shadow);
	}
	.menu button {
		width: 100%;
		padding: 0.35rem 0.55rem;
		border: 0;
		border-radius: 5px;
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.menu button:hover {
		background: var(--bg-hover);
	}
	.sep {
		padding: 0.4rem 0.55rem 0.1rem;
		font-size: 0.72rem;
		color: var(--text-muted);
	}
	.plus {
		position: relative;
		flex: none;
		width: 30px;
		padding-top: 0.75rem;
		display: flex;
		justify-content: center;
		align-items: flex-start;
		background: var(--bg-sidebar);
		border-left: 1px solid var(--border);
	}
	.plus .menu {
		right: 0;
		left: auto;
		top: 2.8rem;
	}
	.dot {
		display: inline-block;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--danger);
	}
	.badge {
		position: absolute;
		top: 0.5rem;
		right: 3px;
	}
</style>
