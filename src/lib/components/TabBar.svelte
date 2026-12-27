<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import Icon from './Icon.svelte';

	/**
	 * The bottom tab bar of a phone (hidden on wider windows): Communities opens the
	 * navigation drawer, Messages the list of conversations, Threads lists the threads of
	 * the community and Search finds channels and messages (PhoneThreads, PhoneSearch).
	 */
	const app = useApp();
	const isDm = $derived(page.url.pathname.startsWith('/channels/@me'));

	const current = $derived(
		app.navOpen ? app.navTab : (app.phoneView ?? (isDm ? 'messages' : 'servers'))
	);

	function servers() {
		app.phoneView = null;
		app.lanes.close('threads');
		app.navTab = 'servers';
		app.navOpen = true;
	}
	function messages() {
		app.phoneView = null;
		app.navTab = 'messages';
		// A new account has no list yet; the drawer shows its message requests.
		app.navOpen = app.empty;
		if (!app.empty) void goto('/channels/@me');
	}
	function threads() {
		app.navOpen = false;
		app.phoneView = 'threads';
	}
	function search() {
		app.navOpen = false;
		app.phoneView = 'search';
	}
</script>

{#if !app.keyboardOpen}
<nav class="tabs" aria-label="Main">
	<button aria-current={current === 'servers' ? 'page' : undefined} onclick={servers}>
		<Icon name="hash" /><span>Communities</span>
	</button>
	<button aria-current={current === 'messages' ? 'page' : undefined} onclick={messages} aria-label={app.requestWaiting ? 'Messages, a message request waits' : 'Messages'}>
		<Icon name="chat" /><span>Messages</span>
		{#if app.requestWaiting}<i class="waiting" aria-hidden="true"></i>{/if}
	</button>
	<button aria-current={current === 'threads' ? 'page' : undefined} onclick={threads}>
		<Icon name="thread" /><span>Threads</span>
	</button>
	<button aria-current={current === 'search' ? 'page' : undefined} onclick={search}>
		<Icon name="search" /><span>Search</span>
	</button>
</nav>
{/if}

<style>
	.waiting {
		position: absolute;
		top: 6px;
		left: calc(50% + 8px);
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--cta);
	}
	button {
		position: relative;
	}
	.tabs {
		display: none;
	}
	@media (max-width: 760px) {
		.tabs {
			position: fixed;
			inset: auto 0 0 0;
			z-index: 40;
			display: grid;
			grid-template-columns: repeat(4, 1fr);
			gap: 0.25rem;
			height: var(--tabbar-h);
			padding: 0.25rem calc(0.5rem + env(safe-area-inset-right)) calc(0.25rem + env(safe-area-inset-bottom)) calc(0.5rem + env(safe-area-inset-left));
			background: var(--bg-sidebar);
			border-top: 1px solid var(--border);
		}
		button {
			display: grid;
			justify-items: center;
			align-content: center;
			gap: 0.1rem;
			min-width: 44px;
			min-height: 44px;
			padding: 0;
			border: 0;
			border-radius: 10px;
			background: transparent;
			color: var(--text-muted);
			font-size: 0.7rem;
		}
		button[aria-current='page'] {
			background: var(--accent-soft);
			color: var(--accent);
		}
	}
</style>
