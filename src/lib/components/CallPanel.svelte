<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { deafenButton, muteButton } from '../logic/call-buttons';
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';

	const app = useApp();
	const call = $derived(app.voice.current);
	let pickerOpen = $state(false);
	async function togglePicker() {
		pickerOpen = !pickerOpen;
		if (pickerOpen) await app.voice.loadDevices();
	}
	const devices = $derived(app.voice.devices);
	/** Phones and some browsers cannot capture the screen. */
	const canShare = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
	const name = $derived.by(() => {
		if (!call) return '';
		const dm = app.dm(call.channel);
		if (dm) return app.dmTitle(dm);
		return Object.values(app.structure).flatMap((s) => s.voice ?? []).find((c) => c.id === call.channel)?.name ?? 'voice';
	});
</script>

<!-- Read in the conversation itself when that is open in the middle. -->
{#if app.voice.notice && !call && app.lanes.main?.channel !== app.voice.notice.channel}
	<p class="notice" role="status">
		{app.voice.notice.text}
		<button class="icon-btn small" aria-label="Dismiss" title="Dismiss" onclick={() => app.voice.dismissNotice()}><Icon name="x" size={14} /></button>
	</p>
{/if}
{#if app.voice.error && !call}
	<p class="error" role="alert">{app.voice.error}</p>
{/if}
{#if call}
	<section class="call" aria-label="Voice call">
		<div class="head">
			<span class="state" class:ok={call.phase === 'connected' && !call.calling} class:bad={call.phase === 'failed'}>{call.text}</span>
			<span class="where">{name}</span>
		</div>
		{#if app.voice.error}<p class="error" role="alert">{app.voice.error}</p>{/if}
		{#if pickerOpen && devices}
			<div class="picker" role="group" aria-label="Devices">
				{#each [['mic', 'Microphone', devices.mics, devices.mic], ['camera', 'Camera', devices.cameras, devices.camera], ['speaker', 'Speaker', devices.speakers, devices.speaker]] as const as [kind, label, list, chosen] (kind)}
					{#if list.length > 0}
						<label>
							{label}
							<select value={chosen} onchange={(e) => app.voice.chooseDevice(kind, e.currentTarget.value)}>
								<option value="">Default</option>
								{#each list as d (d.id)}<option value={d.id}>{d.label}</option>{/each}
							</select>
						</label>
					{/if}
				{/each}
			</div>
		{/if}
		<div class="buttons">
			<button class="icon-btn" class:on={call.muted} aria-pressed={call.selfMute} aria-label={muteButton(call).label} title={muteButton(call).title} onclick={() => app.voice.toggleMute()}>
				<Icon name={call.muted ? 'micOff' : 'mic'} />
			</button>
			<button class="icon-btn" class:on={call.deafened} aria-pressed={call.selfDeaf} aria-label={deafenButton(call).label} title={deafenButton(call).title} onclick={() => app.voice.toggleDeafen()}>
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
			<button class="icon-btn" class:on={pickerOpen} aria-pressed={pickerOpen} aria-label="Audio and video devices" title="Audio and video devices" onclick={togglePicker}>
				<Icon name="settings" />
			</button>
			<button class="icon-btn leave" aria-label="Leave call" title="Leave call" onclick={() => app.voice.leave()}>
				<Icon name="phoneOff" />
			</button>
		</div>
	</section>
{/if}

<style>
	.notice {
		margin: 0;
		padding: 0.5rem 0.75rem;
		font-size: 0.85rem;
		color: var(--text-muted);
	}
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
	.picker {
		display: grid;
		gap: 0.3rem;
		margin-top: 0.4rem;
	}
	.picker label {
		display: grid;
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	.picker select {
		min-width: 0;
		padding: 0.2rem;
		border: 1px solid var(--border);
		border-radius: var(--h-radius-xs);
		background: var(--bg-raised);
		color: var(--text);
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
