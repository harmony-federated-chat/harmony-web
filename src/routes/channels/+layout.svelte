<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import ChannelList from '../../lib/components/ChannelList.svelte';
	import CommunityRail from '../../lib/components/CommunityRail.svelte';
	import DmList from '../../lib/components/DmList.svelte';
	import NavBar from '../../lib/components/NavBar.svelte';
	import UserPanel from '../../lib/components/UserPanel.svelte';
	import ApprovalBanner from '../../lib/components/ApprovalBanner.svelte';
	import WaitingScreen from '../../lib/components/WaitingScreen.svelte';
	import { useApp } from '../../lib/state/context';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const app = useApp();

	const communityId = $derived(page.params.community);
	const isDm = $derived(page.url.pathname.startsWith('/channels/@me'));

	afterNavigate(() => (app.navOpen = false));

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
<div class="shell" class:nav-open={app.navOpen}>
	{#if app.navOpen}
		<button class="scrim" aria-label="Close navigation" onclick={() => (app.navOpen = false)}></button>
	{/if}
	<div class="nav" class:open={app.navOpen}>
		<CommunityRail onnavigate={() => (app.navOpen = false)} />
		<div class="side">
			<NavBar />
			{#if isDm}
				<DmList onnavigate={() => (app.navOpen = false)} />
			{:else if communityId}
				<ChannelList {communityId} onnavigate={() => (app.navOpen = false)} />
			{/if}
			<UserPanel />
		</div>
	</div>
	<div class="content">
		<ApprovalBanner />
		<main>{@render children()}</main>
	</div>
</div>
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
	@media (max-width: 760px) {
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
		.scrim {
			display: block;
			position: absolute;
			inset: 0;
			z-index: 29;
			border: 0;
			background: rgba(0, 0, 0, 0.5);
		}
	}
</style>
