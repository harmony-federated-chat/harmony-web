<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import ChannelList from '../../lib/components/ChannelList.svelte';
	import CommunityRail from '../../lib/components/CommunityRail.svelte';
	import DmList from '../../lib/components/DmList.svelte';
	import NavBar from '../../lib/components/NavBar.svelte';
	import UserPanel from '../../lib/components/UserPanel.svelte';
	import VoicePreview from '../../lib/components/VoicePreview.svelte';
	import CallPanel from '../../lib/components/CallPanel.svelte';
	import CallNotice from '../../lib/components/CallNotice.svelte';
	import IncomingCall from '../../lib/components/IncomingCall.svelte';
	import ApprovalBanner from '../../lib/components/ApprovalBanner.svelte';
	import BackupReminder from '../../lib/components/BackupReminder.svelte';
	import OwnProfileNotice from '../../lib/components/OwnProfileNotice.svelte';
	import PhoneSearch from '../../lib/components/PhoneSearch.svelte';
	import PhoneThreads from '../../lib/components/PhoneThreads.svelte';
	import TabBar from '../../lib/components/TabBar.svelte';
	import WaitingScreen from '../../lib/components/WaitingScreen.svelte';
	import { swipes } from '../../lib/swipe-action';
	import type { Swipe } from '../../lib/logic/swipe';
	import { Viewport } from '../../lib/logic/keyboard';
	import { useApp } from '../../lib/state/context';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const app = useApp();

	const communityId = $derived(page.params.community);
	const isDm = $derived(page.url.pathname.startsWith('/channels/@me'));

	// The community on the screen is taken away: the start page.
	$effect(() => {
		app.shownCommunity = communityId ?? null;
		return () => (app.shownCommunity = null);
	});
	let gone = app.goHome;
	$effect(() => {
		if (app.goHome === gone) return;
		gone = app.goHome;
		void goto('/channels/@me');
	});

	// A phone: the drawer shows the communities or the direct messages, by the bottom tab.
	let phone = $state(false);
	onMount(() => {
		const mq = matchMedia('(max-width: 760px)');
		const sync = () => (phone = mq.matches);
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});
	const showDms = $derived(phone ? app.navTab === 'messages' : isDm);
	/** The community whose channels the Communities tab lists: the open one, else the first. */
	const listed = $derived(communityId ?? (phone ? app.communities[0]?.id : undefined));

	// The on-screen keyboard: the shell takes the visible height, the tab bar gives up its row.
	onMount(() => {
		const vp = new Viewport();
		const sync = () => {
			const v = window.visualViewport;
			const open = vp.update(window.innerHeight, v?.height ?? window.innerHeight, window.innerWidth);
			app.keyboardOpen = phone && open;
			// A resize (the keyboard) interrupting a swipe must not leave the drawer part open.
			if (app.keyboardOpen) app.navOpen = false;
			document.documentElement.style.setProperty('--vvh', `${vp.height}px`);
			// iOS scrolls the page up to the focused field: the shell is as high as what is visible.
			if (app.keyboardOpen) window.scrollTo(0, 0);
		};
		sync();
		window.visualViewport?.addEventListener('resize', sync);
		window.addEventListener('resize', sync);
		return () => {
			window.visualViewport?.removeEventListener('resize', sync);
			window.removeEventListener('resize', sync);
		};
	});

	afterNavigate((nav) => {
		if (!app.keepNav) app.navOpen = false;
		// A community without a known channel goes on to its first one by itself.
		if (nav.to?.params?.channel || isDm) app.keepNav = false;
		app.phoneView = null;
	});

	// Swipe right opens the drawer, from anywhere: the edge is Android's Back. Swipe left closes it.
	function onswipe(s: Swipe) {
		if (!phone) return;
		if (app.navOpen && s.dir === 'left') app.navOpen = false;
		else if (!app.navOpen && s.dir === 'right' && !app.lanes.panel) app.navOpen = true;
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			app.navOpen = false;
		}
	}
</script>

<svelte:window {onkeydown} />

{#if app.approvalUi.state !== 'approved'}
	<WaitingScreen />
{:else}
<div class="shell" class:nav-open={app.navOpen} class:kb={app.keyboardOpen} use:swipes={onswipe}>
	{#if app.navOpen}
		<button class="scrim" aria-label="Close navigation" onclick={() => (app.navOpen = false)}></button>
	{/if}
	<div class="nav" class:open={app.navOpen}>
		{#if !(phone && showDms)}
			<CommunityRail onnavigate={() => (app.navOpen = false)} />
		{/if}
		<div class="side">
			<NavBar />
			{#if showDms}
				<DmList onnavigate={() => (app.navOpen = false)} />
			{:else if listed}
				<ChannelList communityId={listed} onnavigate={() => (app.navOpen = false)} />
			{/if}
			<CallPanel />
			<UserPanel />
		</div>
	</div>
	<div class="content">
		<IncomingCall />
		<CallNotice />
		<ApprovalBanner />
		<BackupReminder />
		<OwnProfileNotice />
		<main>
			{@render children()}
			{#if app.phoneView}
				<div class="phoneview">
					{#if app.phoneView === 'threads'}<PhoneThreads communityId={listed} />{:else}<PhoneSearch />{/if}
				</div>
			{/if}
		</main>
		<VoicePreview />
	</div>
</div>
<TabBar />
{/if}

<style>
	.shell {
		display: flex;
		height: 100dvh;
		overflow: hidden;
		position: relative;
	}
	.nav {
		display: flex;
		flex: none;
	}
	.side {
		display: flex;
		flex-direction: column;
		width: 248px;
		background: var(--bg-sidebar);
		min-height: 0;
	}
	.content {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		background: var(--bg-main);
	}
	main {
		display: flex;
		flex: 1;
		min-height: 0;
		min-width: 0;
		background: var(--bg-main);
	}
	.scrim {
		display: none;
	}
	.phoneview {
		display: none;
	}
	@media (max-width: 760px) {
		/* The bottom tab bar (TabBar) takes its own row below the shell. */
		.shell {
			height: calc(100dvh - var(--tabbar-h));
			padding-left: env(safe-area-inset-left);
			padding-right: env(safe-area-inset-right);
		}
		/* The keyboard is up: the visible height, with no tab bar. */
		.shell.kb {
			height: var(--vvh);
		}
		main {
			position: relative;
		}
		.phoneview {
			position: absolute;
			inset: 0;
			z-index: 25;
			display: flex;
		}
		.nav {
			position: absolute;
			inset: 0 auto 0 0;
			z-index: 30;
			transform: translateX(-100%);
			visibility: hidden;
			transition:
				transform 0.2s,
				visibility 0.2s;
			box-shadow: var(--shadow);
		}
		.nav.open {
			transform: none;
			visibility: visible;
		}
		.side {
			width: min(248px, calc(100vw - 72px));
		}
		/* An open folder's column takes another 72px; a strip of scrim stays beside the drawer. */
		.nav:has(:global(.folder-column)) .side {
			width: min(248px, calc(100vw - 160px));
		}
		.scrim {
			display: block;
			position: absolute;
			inset: 0;
			z-index: 29;
			border: 0;
			background: var(--scrim);
		}
	}
</style>
