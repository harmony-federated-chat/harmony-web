<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { useApp } from '../state/context';
	import type { Presence } from '../backend/types';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import { presenceWord } from '../logic/status';

	const app = useApp();
	const options: Presence[] = ['online', 'idle', 'dnd', 'offline'];
</script>

{#if app.me}
	<div class="panel">
		<Avatar id={app.me.id} name={app.me.displayName} size={34} presence={app.me.presence} self picture={{ user: app.me.id }} />
		<div class="who">
			<button class="name" onclick={(e) => app.openProfile(app.me!.id, undefined, undefined, e.currentTarget.getBoundingClientRect())}>{app.me.displayName}</button>
			{#if app.statusLineOf(app.me.id)}<small class="line">{app.statusLineOf(app.me.id)}</small>{/if}
			<select
				aria-label="Your status"
				value={app.ownChoice}
				onchange={async (e) => {
					const select = e.currentTarget;
					await app.setPresence(select.value as Presence);
					// Not taken: the list shows again what the status is.
					if (app.me) select.value = app.ownChoice;
				}}
			>
				{#each options as o}
					<option value={o}>{presenceWord(o, true)}</option>
				{/each}
			</select>
			{#if app.me.presence !== app.ownChoice}<small class="line">{presenceWord(app.me.presence, true)} on another device</small>{/if}
		</div>
		<button class="icon-btn" aria-label="Set status" title="Set status" onclick={() => (app.statusOpen = true)}><Icon name="smile" /></button>
		<a class="icon-btn" href="/settings" aria-label="Settings"><Icon name="settings" /></a>
	</div>
{/if}

<style>
	.name {
		padding: 0;
		border: 0;
		background: none;
		font-weight: 700;
		text-align: left;
	}
	.line {
		overflow: hidden;
		color: var(--text-faint);
		font-size: 0.75rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.panel {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.55rem 0.6rem;
		border-top: 1px solid var(--border);
		background: var(--bg-sidebar);
	}
	.who {
		display: grid;
		min-width: 0;
		flex: 1;
		line-height: 1.2;
	}
	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 0.9rem;
	}
	select {
		width: 100%;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--text-muted);
		font-size: 0.78rem;
		cursor: pointer;
	}
	select option {
		background: var(--bg-raised);
		color: var(--text);
	}
	.icon-btn {
		text-decoration: none;
	}
</style>
