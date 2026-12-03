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
	import { parseRoute } from '../lib/logic/routes';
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
		void app.init();
		return () => mq.removeEventListener('change', onChange);
	});

	// Send people to the right place for their auth state.
	$effect(() => {
		if (!app.ready) return;
		const route = parseRoute(page.url.pathname);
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

{#if app.ready}
	{@render children()}
{:else}
	<div class="splash" role="status">Loading Harmony…</div>
{/if}

<style>
	.splash {
		display: grid;
		place-items: center;
		height: 100dvh;
		color: var(--text-muted);
	}
</style>
