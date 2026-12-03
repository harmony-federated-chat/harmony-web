<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import type { Presence } from '../backend/types';
	import { hueFor, initials } from '../logic/members';

	let {
		id,
		name,
		size = 40,
		presence,
		square = false
	}: { id: string; name: string; size?: number; presence?: Presence; square?: boolean } = $props();
</script>

<span
	class="avatar"
	class:square
	style:--size="{size}px"
	style:--hue={hueFor(id)}
	role="img"
	aria-label={name}
>
	<span aria-hidden="true">{initials(name)}</span>
	{#if presence}
		<span class="dot {presence}" title={presence}></span>
	{/if}
</span>

<style>
	.avatar {
		position: relative;
		flex: none;
		display: inline-grid;
		place-items: center;
		width: var(--size);
		height: var(--size);
		border-radius: 50%;
		background: hsl(var(--hue) 45% 38%);
		color: #fff;
		font-weight: 700;
		font-size: calc(var(--size) * 0.38);
		user-select: none;
	}
	.avatar.square {
		border-radius: calc(var(--size) * 0.3);
	}
	.dot {
		position: absolute;
		right: -2px;
		bottom: -2px;
		width: max(10px, calc(var(--size) * 0.3));
		height: max(10px, calc(var(--size) * 0.3));
		border-radius: 50%;
		border: 2px solid var(--bg-sidebar);
		background: var(--offline);
	}
	.dot.online {
		background: var(--online);
	}
	.dot.idle {
		background: var(--idle);
	}
	.dot.dnd {
		background: var(--dnd);
	}
</style>
