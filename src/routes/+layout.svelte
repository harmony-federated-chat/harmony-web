<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { createBackend } from '../lib/backend';
	import { AppState } from '../lib/state/app.svelte';
	import { provideApp } from '../lib/state/context';
	import ProfileDialog from '../lib/components/ProfileDialog.svelte';
	import StatusDialog from '../lib/components/StatusDialog.svelte';
	import ManageDialogs from '../lib/components/ManageDialogs.svelte';
	import ChanPermsDialog from '../lib/components/ChanPermsDialog.svelte';
	import ModerateDialog from '../lib/components/ModerateDialog.svelte';
	import ModDialogs from '../lib/components/ModDialogs.svelte';
	import PrefsDialogs from '../lib/components/PrefsDialogs.svelte';
	import { channelPath, dmPath, parseRoute } from '../lib/logic/routes';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const app = new AppState(createBackend());
	provideApp(app);

	onMount(() => {
		app.applyTheme();
		app.membersOpen = window.innerWidth > 1100;
		const mq = matchMedia('(prefers-color-scheme: dark)');
		const onChange = () => app.theme === 'system' && app.applyTheme();
		mq.addEventListener('change', onChange);
		// A click on a browser notification opens its conversation.
		const onOpen = (e: Event) => {
			const id = (e as CustomEvent<string>).detail;
			const community = app.communityOf(id);
			void goto(community ? channelPath(community, id) : dmPath(id));
		};
		window.addEventListener('harmony:open', onOpen);
		// The way back from the identity provider finishes the sign-in itself; in a step-up
		// popup it must not start a second chat client on the same keys.
		if (parseRoute(location.pathname).kind !== 'callback') void app.init();
		return () => {
			mq.removeEventListener('change', onChange);
			window.removeEventListener('harmony:open', onOpen);
		};
	});

	// Send people to the right place for their auth state.
	$effect(() => {
		if (!app.ready) return;
		const route = parseRoute(page.url.pathname);
		if (route.kind === 'callback') return;
		const public_ = route.kind === 'login';
		if (!app.me && !public_) {
			const back = route.kind === 'home' ? '' : `?next=${encodeURIComponent(page.url.pathname)}`;
			void goto('/login' + back, { replaceState: true });
		} else if (app.me && (route.kind === 'login' || route.kind === 'home')) {
			void goto('/channels/@me', { replaceState: true });
		}
	});
</script>

<svelte:head><title>Harmony</title></svelte:head>

{#if app.ready || parseRoute(page.url.pathname).kind === 'callback'}
	{@render children()}
	{#if app.me}
		<ProfileDialog />
		<StatusDialog />
		<ManageDialogs />
		<ChanPermsDialog />
		<ModerateDialog />
		<ModDialogs />
		<PrefsDialogs />
	{/if}
	{#if app.error}
		<div class="toast" role="alert">
			<span>{app.error}</span>
			<button class="icon-btn" aria-label="Dismiss" onclick={() => (app.error = null)}>×</button>
		</div>
	{/if}
{:else}
	<div class="splash" role="status">Loading Harmony…</div>
{/if}

<style>
	.toast {
		position: fixed;
		left: 50%;
		bottom: 24px;
		transform: translateX(-50%);
		z-index: 100;
		display: flex;
		align-items: center;
		gap: 12px;
		max-width: min(560px, calc(100vw - 32px));
		padding: 10px 14px;
		border-radius: 8px;
		background: var(--bg-raised, var(--bg-sidebar));
		color: var(--text);
		box-shadow: var(--shadow);
	}
	.splash {
		display: grid;
		place-items: center;
		height: 100dvh;
		color: var(--text-muted);
	}
</style>
