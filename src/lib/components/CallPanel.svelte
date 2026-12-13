<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';

	const app = useApp();
	const call = $derived(app.voice.current);
	/** Phones and some browsers cannot capture the screen. */
	const canShare = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
	const name = $derived(call ? (Object.values(app.structure).flatMap((s) => s.voice ?? []).find((c) => c.id === call.channel)?.name ?? 'voice') : '');
</script>

{#if app.voice.error && !call}
	<p class="error" role="alert">{app.voice.error}</p>
{/if}
{#if call}
	<section class="call" aria-label="Voice call">
		<div class="head">
			<span class="state" class:ok={call.phase === 'connected'} class:bad={call.phase === 'failed'}>{call.text}</span>
			<span class="where">{name}</span>
		</div>
		{#if app.voice.error}<p class="error" role="alert">{app.voice.error}</p>{/if}
		<div class="buttons">
			<button class="icon-btn" class:on={call.muted} aria-pressed={call.muted} aria-label={call.muted ? 'Unmute' : 'Mute'} title={call.serverMuted ? 'A moderator muted you' : call.muted ? 'Unmute' : 'Mute'} onclick={() => app.voice.toggleMute()}>
				<Icon name={call.muted ? 'micOff' : 'mic'} />
			</button>
			<button class="icon-btn" class:on={call.deafened} aria-pressed={call.deafened} aria-label={call.deafened ? 'Undeafen' : 'Deafen'} title={call.deafened ? 'Undeafen' : 'Deafen'} onclick={() => app.voice.toggleDeafen()}>
				<Icon name={call.deafened ? 'headphonesOff' : 'headphones'} />
			</button>
			<button class="icon-btn" class:on={call.camera} aria-pressed={call.camera} aria-label={call.camera ? 'Turn camera off' : 'Turn camera on'} title={call.camera ? 'Turn camera off' : 'Turn camera on'} onclick={() => app.voice.toggleCamera()}>
				<Icon name={call.camera ? 'video' : 'videoOff'} />
			</button>
			{#if canShare}
				<button class="icon-btn" class:on={call.screen} aria-pressed={call.screen} aria-label={call.screen ? 'Stop sharing' : 'Share your screen'} title={call.screen ? 'Stop sharing' : 'Share your screen'} onclick={() => app.voice.toggleScreen()}>
					<Icon name="screen" />
				</button>
			{/if}
			<button class="icon-btn leave" aria-label="Leave call" title="Leave call" onclick={() => app.voice.leave()}>
				<Icon name="phoneOff" />
			</button>
		</div>
	</section>
{/if}

<style>
	.call {
		padding: 0.5rem 0.6rem;
		border-top: 1px solid var(--border);
		background: var(--bg-sidebar);
	}
	.head {
		display: flex;
		flex-direction: column;
		line-height: 1.25;
	}
	.state {
		font-size: 0.85rem;
		font-weight: 700;
		color: var(--text-muted);
	}
	.state.ok {
		color: var(--success);
	}
	.state.bad {
		color: var(--danger);
	}
	.where {
		overflow: hidden;
		color: var(--text-faint);
		font-size: 0.75rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.buttons {
		display: flex;
		gap: 0.25rem;
		margin-top: 0.35rem;
	}
	.icon-btn.on {
		background: var(--accent-soft);
	}
	.leave {
		margin-left: auto;
	}
	.error {
		margin: 0.3rem 0.6rem;
		color: var(--danger);
		font-size: 0.8rem;
	}
</style>
