<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { page } from '$app/state';
	import { useApp } from '../state/context';
	import { parseRoute } from '../logic/routes';
	import Icon from './Icon.svelte';

	/**
	 * The bottom tab bar of a phone (hidden on wider windows): Servers and Messages open the
	 * navigation drawer on the communities or the direct messages, Threads opens the thread list of
	 * the open channel (a channel's threads are a panel, see ChatView), Search the quick search.
	 */
	const app = useApp();
	const route = $derived(parseRoute(page.url.pathname));
	const isDm = $derived(page.url.pathname.startsWith('/channels/@me'));

	const current = $derived(
		app.nav.searchOpen
			? 'search'
			: app.navOpen
				? app.navTab
				: app.lanes.panel === 'threads'
					? 'threads'
					: isDm
						? 'messages'
						: 'servers'
	);

	function servers() {
		app.lanes.close('threads');
		app.navTab = 'servers';
		app.navOpen = true;
	}
	function messages() {
		app.navTab = 'messages';
		app.navOpen = true;
	}
	function threads() {
		app.navOpen = false;
		// Outside a channel there is no thread list: choose a channel first.
		if (route.kind === 'channel') app.lanes.open('threads');
		else servers();
	}
	function search() {
		app.navOpen = false;
		app.nav.searchOpen = true;
	}
</script>

<nav class="tabs" aria-label="Main">
	<button aria-current={current === 'servers' ? 'page' : undefined} onclick={servers}>
		<Icon name="hash" /><span>Servers</span>
	</button>
	<button aria-current={current === 'messages' ? 'page' : undefined} onclick={messages}>
		<Icon name="chat" /><span>Messages</span>
	</button>
	<button aria-current={current === 'threads' ? 'page' : undefined} onclick={threads}>
		<Icon name="thread" /><span>Threads</span>
	</button>
	<button aria-current={current === 'search' ? 'page' : undefined} onclick={search}>
		<Icon name="search" /><span>Search</span>
	</button>
</nav>

<style>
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
