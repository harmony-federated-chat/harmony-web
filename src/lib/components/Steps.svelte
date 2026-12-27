<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	// One step of a stepper: where it is, a short heading and what the step needs. The heading takes
	// the focus at each new step, so that keys and screen readers start there; a step with one field
	// to type in gives it to the field instead.
	import { tick, type Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let {
		step,
		of,
		heading,
		onback,
		focus = true,
		children
	}: { step: number; of: number; heading: string; onback?: () => void; focus?: boolean; children: Snippet } = $props();

	const id = $props.id();
	let title: HTMLHeadingElement | undefined = $state();

	$effect(() => {
		void heading;
		// After the dialog around it has opened and put the focus on its first button.
		if (focus) void tick().then(() => title?.focus());
	});
</script>

<div class="steps">
	<div class="top">
		{#if onback}
			<button class="back" type="button" onclick={onback}><Icon name="left" />Back</button>
		{/if}
		<span class="count" id="{id}-count">Step {step} of {of}</span>
	</div>
	<h3 bind:this={title} tabindex="-1" aria-describedby="{id}-count">{heading}</h3>
	{@render children()}
</div>

<style>
	.steps {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 0.75rem;
		width: 100%;
		text-align: center;
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: center;
		position: relative;
		min-height: 1.75rem;
	}
	.back {
		position: absolute;
		left: 0;
		display: flex;
		align-items: center;
		gap: 0.15rem;
		padding: 0.25rem 0.25rem 0.25rem 0;
		border: 0;
		background: none;
		color: var(--accent);
		font-size: 0.85rem;
	}
	.count {
		color: var(--text-faint);
		font-size: 0.8rem;
	}
	h3 {
		margin: 0;
		font-size: 1.05rem;
		text-wrap: balance;
	}
	h3:focus {
		outline: none;
	}
</style>
