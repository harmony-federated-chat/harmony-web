<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { toastBottom, toastMs } from '../logic/errors';
	import { useApp } from '../state/context';

	/** The message of the app (`app.error`): above every text field, gone by itself, but not while
	 * the pointer or the focus is on it. */
	const app = useApp();
	const note = $derived(app.noted && app.noted.text === app.error ? app.noted : null);
	let hovered = $state(false);
	let focused = $state(false);
	let bottom = $state(24);

	$effect(() => {
		if (!app.error || hovered || focused) return;
		const timer = setTimeout(() => (app.error = null), toastMs(note ? 'note' : 'error'));
		return () => clearTimeout(timer);
	});

	// A new message starts afresh: the pointer may have left with the one before.
	$effect(() => {
		if (!app.error) hovered = focused = false;
	});

	// Where the fields are now: they grow with their text and come and go with the panels.
	$effect(() => {
		if (!app.error && !app.stopped) return;
		const place = () => {
			const tops = [...document.querySelectorAll('.composer, nav[aria-label="Main"]')]
				.map((el) => el.getBoundingClientRect())
				.filter((r) => r.height > 0)
				.map((r) => r.top);
			bottom = toastBottom(window.innerHeight, tops);
		};
		place();
		const timer = setInterval(place, 250);
		return () => clearInterval(timer);
	});
</script>

{#if app.stopped}
	<div class="toast" role="alert" style:bottom="{bottom}px">
		<span>Harmony has stopped working. Keep a copy of what you need from this page, then reload it.</span>
		<button class="btn small" onclick={() => app.reloadStopped()}>Reload</button>
		<button class="icon-btn" aria-label="Dismiss" title="Dismiss" onclick={() => (app.stopped = false)}>×</button>
	</div>
{:else if app.error}
	<div
		class="toast"
		role="alert"
		style:bottom="{bottom}px"
		onpointerenter={() => (hovered = true)}
		onpointerleave={() => (hovered = false)}
		onfocusin={() => (focused = true)}
		onfocusout={() => (focused = false)}
	>
		<span>{app.error}</span>
		{#if note?.action}
			<a class="btn small" href={note.action.href} onclick={() => (app.error = null)}>{note.action.label}</a>
		{/if}
		<button class="icon-btn" aria-label="Dismiss" title="Dismiss" onclick={() => (app.error = null)}>×</button>
	</div>
{/if}

<style>
	.toast {
		position: fixed;
		left: 50%;
		transform: translateX(-50%);
		z-index: 100;
		display: flex;
		align-items: center;
		gap: 12px;
		width: max-content;
		max-width: min(560px, calc(100vw - 32px));
		padding: 10px 14px;
		border-radius: var(--h-radius-md);
		background: var(--bg-raised, var(--bg-sidebar));
		color: var(--text);
		box-shadow: var(--shadow);
	}
	.btn {
		flex: none;
		text-decoration: none;
	}
</style>
