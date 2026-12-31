<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import ReadersButton from './ReadersButton.svelte';
	import { deafenButton, muteButton } from '../logic/call-buttons';
	import { useApp } from '../state/context';
	import { roundLayout, stageItems, type StageTile } from '../logic/voiceview';
	import { show, watch } from '../voice/tile-actions';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import MenuButton from './MenuButton.svelte';

	/** The view of one call: a voice channel's page, or a DM's page (`?call=1`). */
	let { channel, title, back, lockedIn }: { channel: string; title: string; back?: { label: string; href: string }; lockedIn?: string } = $props();
	const app = useApp();
	const voice = app.voice;
	const call = $derived(voice.current?.channel === channel ? voice.current : null);
	const tilesById = $derived(new Map(voice.tiles.map((t) => [t.id, t])));
	const members = $derived(voice.membersIn(channel));
	const memberOf = (connectionId: string) => members.find((m) => m.connectionId === connectionId);
	const items = $derived(call ? stageItems(voice.tiles, members, voice.activeSpeaker, voice.focusId) : { main: null, others: [] });
	// With no video at all, everybody is a round picture, in the order they are listed.
	const voicesOnly = $derived(voice.tiles.length === 0);
	let areaW = $state(0);
	let areaH = $state(0);
	const round = $derived(roundLayout(members.length, areaW - 16, areaH - 16));
	const canShare = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

	let mainEl = $state<HTMLElement | null>(null);
	let fullscreen = $state(false);
	$effect(() => {
		const sync = () => (fullscreen = !!document.fullscreenElement && document.fullscreenElement === mainEl);
		document.addEventListener('fullscreenchange', sync);
		return () => document.removeEventListener('fullscreenchange', sync);
	});
	function toggleFullscreen() {
		if (document.fullscreenElement) void document.exitFullscreen();
		else void mainEl?.requestFullscreen?.().catch(() => {});
	}

	const label = (t: StageTile) => {
		const tile = tilesById.get(t.id);
		const name = memberOf(t.connectionId)?.name ?? app.nameAt(channel, t.fid);
		return `${name}${t.kind === 'screen' ? ' (screen)' : ''}${tile?.local || (t.kind === 'avatar' && t.connectionId === own) ? ' (you)' : ''}`;
	};
	const own = $derived(voice.ownConnection);
	const report = (id: string, w: number, v: boolean) => voice.report(id, w, v);
</script>

{#snippet tile(t: StageTile, big: boolean)}
	{@const real = tilesById.get(t.id)}
	{@const m = memberOf(t.connectionId)}
	<figure class="tile" class:big class:screen={t.kind === 'screen'} class:speaking={m?.speaking} data-testid={big ? 'stage-main' : 'stage-other'} data-kind={t.kind}>
		{#if real}
			<video use:show={real.stream} use:watch={{ id: t.id, report }} muted playsinline autoplay></video>
		{:else}
			{@const who = app.shownAt(channel, t.fid)}
			<div class="avatar"><Avatar id={who.seed} name={who.name} picture={who.picture} size={big ? 128 : 40} /></div>
		{/if}
		{#if real}
			<button class="icon-btn focus" aria-label={`${voice.focusId === t.id ? 'Unfocus' : 'Focus'} ${label(t)}`} onclick={() => voice.focus(t.id)}>
				<Icon name="screen" size={14} />
			</button>
		{:else if !big}
			<button class="whole" aria-label={`Focus ${label(t)}`} onclick={() => voice.focus(t.id)}></button>
		{/if}
		{#if big}
			{@render fullButton()}
		{/if}
		<figcaption><span class="name">{label(t)}</span>{#if m && voice.isUnverified(m.connectionId)} <span class="unverified" aria-label="not verified">not verified</span>{/if}</figcaption>
	</figure>
{/snippet}

{#snippet fullButton()}
	<button class="icon-btn full" aria-label={fullscreen ? 'Leave full screen' : 'Full screen'} title={fullscreen ? 'Leave full screen' : 'Full screen'} onclick={toggleFullscreen}>
		<Icon name={fullscreen ? 'shrink' : 'expand'} size={16} />
	</button>
{/snippet}

<section class="stage" aria-label={`Voice channel ${title}`} data-testid="voice-stage">
	<header>
		<MenuButton />
		<h2>{title}</h2>
		{#if lockedIn}{#key channel}<ReadersButton {channel} community={lockedIn} />{/key}{/if}
		{#if back}<a href={back.href}>{back.label}</a>{/if}
		{#if call}<span class="state">{call.text}</span>{/if}
	</header>
	{#if !call}
		<div class="join">
			<p>You are not in this call.</p>
			<button class="btn primary" disabled={!!voice.unsupportedReason} onclick={() => (app.dm(channel) ? voice.startCall(channel) : voice.join(channel))}>Join {title}</button>
			{#if voice.error}<p class="error" role="alert">{voice.error}</p>{/if}
		</div>
	{:else}
		<div class="main" class:voices={voicesOnly} bind:this={mainEl} bind:clientWidth={areaW} bind:clientHeight={areaH}>
			{#if voicesOnly}
				<ul class="people" aria-label="Participants" style:--size="{round.size}px" style:--cols={round.cols}>
					{#each members as m (m.connectionId)}
						{@const who = app.shownAt(channel, m.fid)}
						{@const id = `avatar:${m.connectionId}`}
						{@const name = `${m.name}${m.connectionId === own ? ' (you)' : ''}`}
						<li class="person" class:speaking={m.speaking} class:focused={voice.focusId === id} data-testid="stage-person" data-kind="avatar">
							<span class="ring"><Avatar id={who.seed} name={who.name} picture={who.picture} size={round.size} /></span>
							<span class="who">
								<span class="name">{name}</span>
								{#if m.serverMuted}<span class="flag danger" role="img" aria-label="server muted" title="server muted"><Icon name="micOff" size={13} /></span>
								{:else if m.muted}<span class="flag" role="img" aria-label="muted" title="muted"><Icon name="micOff" size={13} /></span>{/if}
								{#if m.deafened}<span class="flag" role="img" aria-label="deafened" title="deafened"><Icon name="headphonesOff" size={13} /></span>{/if}
							</span>
							{#if voice.isUnverified(m.connectionId)}<span class="unverified">not verified</span>{/if}
							<button class="whole" aria-label={`${voice.focusId === id ? 'Unfocus' : 'Focus'} ${name}`} onclick={() => voice.focus(id)}></button>
						</li>
					{/each}
				</ul>
				{@render fullButton()}
			{:else if items.main}
				{#key items.main.id}{@render tile(items.main, true)}{/key}
			{/if}
		</div>
		{#if !voicesOnly && items.others.length > 0}
			<div class="strip" aria-label="Participants">
				{#each items.others as t (t.id)}{@render tile(t, false)}{/each}
			</div>
		{/if}
		<div class="controls" role="group" aria-label="Call controls">
			<button class="icon-btn" class:on={call.muted} aria-pressed={call.selfMute} aria-label={muteButton(call).label} title={muteButton(call).title} onclick={() => voice.toggleMute()}>
				<Icon name={call.muted ? 'micOff' : 'mic'} />
			</button>
			<button class="icon-btn" class:on={call.deafened} aria-pressed={call.selfDeaf} aria-label={deafenButton(call).label} title={deafenButton(call).title} onclick={() => voice.toggleDeafen()}>
				<Icon name={call.deafened ? 'headphonesOff' : 'headphones'} />
			</button>
			<button class="icon-btn" class:on={call.camera} aria-pressed={call.camera} aria-label={call.camera ? 'Turn camera off' : 'Turn camera on'} onclick={() => voice.toggleCamera()}>
				<Icon name={call.camera ? 'video' : 'videoOff'} />
			</button>
			{#if canShare}
				<button class="icon-btn" class:on={call.screen} aria-pressed={call.screen} aria-label={call.screen ? 'Stop sharing' : 'Share your screen'} onclick={() => voice.toggleScreen()}>
					<Icon name="screen" />
				</button>
			{/if}
			<button class="icon-btn leave" aria-label="Leave call" onclick={() => voice.leave()}>
				<Icon name="phoneOff" />
			</button>
		</div>
	{/if}
</section>

<style>
	.stage {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		min-height: 0;
		gap: 0.5rem;
		padding: 0.5rem;
		background: var(--bg-main);
	}
	header {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
	}
	h2 {
		margin: 0;
		font-size: 1rem;
	}
	.state {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.join {
		margin: auto;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
	}
	.main {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
	}
	.main.voices {
		overflow: auto;
		padding: 8px;
	}
	/* Centred both ways by the auto margin, which still lets a long list scroll from its top. */
	.people {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 16px;
		width: calc(var(--cols) * (var(--size) + 48px) - 16px);
		max-width: 100%;
		margin: auto;
		padding: 0;
		list-style: none;
	}
	.person {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		width: calc(var(--size) + 32px);
		height: calc(var(--size) + 48px);
		border-radius: var(--h-radius-sm);
	}
	.person.focused {
		background: var(--bg-hover);
	}
	.ring {
		display: flex;
		margin: 4px 0 6px;
		border-radius: 50%;
	}
	.person.speaking .ring {
		box-shadow: 0 0 0 3px var(--ok);
	}
	.who {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.2rem;
		max-width: 100%;
		font-size: 0.8rem;
		line-height: 1.2rem;
	}
	.tile:not(.big) figcaption .name,
	.person .name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.flag {
		display: flex;
		color: var(--text-muted);
	}
	.flag.danger {
		color: var(--danger);
	}
	.person .unverified {
		font-size: 0.7rem;
		line-height: 1;
	}
	.tile {
		position: relative;
		margin: 0;
		overflow: hidden;
		border-radius: var(--h-radius-sm);
		background: var(--bg-hover);
	}
	.tile.big {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.tile.big video {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.tile:not(.big) {
		width: 160px;
		height: 90px;
		flex: none;
	}
	.tile:not(.big) video {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	/* A tile without video in the strip: the picture, with the name under it rather than over it. */
	.tile:not(.big)[data-kind='avatar'] {
		height: 90px;
	}
	.tile:not(.big) .avatar {
		height: calc(100% - 1.5rem);
		padding-top: 0.2rem;
	}
	.tile:not(.big)[data-kind='avatar'] figcaption {
		display: flex;
		flex-direction: column;
		max-width: calc(100% - 0.6rem);
		box-sizing: border-box;
		line-height: 1.1;
	}
	.tile.speaking {
		outline: 2px solid var(--ok);
	}
	.avatar {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
	}
	.strip {
		display: flex;
		gap: 0.4rem;
		justify-content: safe center;
		overflow-x: auto;
		flex: none;
		/* Room for the speaking outline, which the scrolling would cut off. */
		padding: 2px;
	}
	.whole {
		position: absolute;
		inset: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	.unverified {
		color: var(--danger);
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
	.focus,
	.full {
		position: absolute;
		top: 0.2rem;
		opacity: 0;
	}
	.focus {
		right: 0.2rem;
	}
	.full {
		right: 2rem;
	}
	.voices > .full {
		right: 0.2rem;
		opacity: 1;
	}
	.tile:hover .focus,
	.tile:hover .full,
	.focus:focus-visible,
	.full:focus-visible {
		opacity: 1;
	}
	.controls {
		/* The same buttons as the sidebar's call panel, so they stay reachable in the view. */
		display: flex;
		justify-content: center;
		gap: 0.5rem;
		flex: none;
	}
	.main:fullscreen {
		padding: 0;
		background: var(--bg-sidebar);
	}
	@media (max-width: 760px) {
		header {
			align-items: center;
			min-height: 2.75rem;
		}
	}
	@media (max-width: 520px) {
		.tile:not(.big) {
			width: 96px;
			height: 54px;
		}
		.focus,
		.full {
			opacity: 1;
		}
	}
</style>
