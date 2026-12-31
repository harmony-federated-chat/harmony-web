<!--
SPDX-FileCopyrightText: 2026 Harmony contributors
SPDX-License-Identifier: Apache-2.0 OR MIT
-->
<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { createBackend } from '../lib/backend';
	import ConfirmDialog from '../lib/components/ConfirmDialog.svelte';
	import { AppState } from '../lib/state/app.svelte';
	import { provideApp } from '../lib/state/context';
	import ProfileDialog from '../lib/components/ProfileDialog.svelte';
	import ConfirmProfile from '../lib/components/ConfirmProfile.svelte';
	import StatusDialog from '../lib/components/StatusDialog.svelte';
	import ManageDialogs from '../lib/components/ManageDialogs.svelte';
	import ChanPermsDialog from '../lib/components/ChanPermsDialog.svelte';
	import CommunityScreen from '../lib/components/CommunityScreen.svelte';
	import ModDialogs from '../lib/components/ModDialogs.svelte';
	import PersonaDialogs from '../lib/components/PersonaDialogs.svelte';
	import PrefsDialogs from '../lib/components/PrefsDialogs.svelte';
	import WayOutDialogs from '../lib/components/WayOutDialogs.svelte';
	import PwaBanner from '../lib/components/PwaBanner.svelte';
	import PasskeyGate from '../lib/components/PasskeyGate.svelte';
	import NewWayDialog from '../lib/components/NewWayDialog.svelte';
	import ElsewhereScreen from '../lib/components/ElsewhereScreen.svelte';
	import SignedOutScreen from '../lib/components/SignedOutScreen.svelte';
	import QuickSearch from '../lib/components/QuickSearch.svelte';
	import CommunityDialogs from '../lib/components/CommunityDialogs.svelte';
	import WriteDialog from '../lib/components/WriteDialog.svelte';
	import ThreadDialogs from '../lib/components/ThreadDialogs.svelte';
	import Toast from '../lib/components/Toast.svelte';
	import { isField, overlayOpen, paneField } from '../lib/field';
	import { keepPage } from '../lib/logic/drop-files';
	import { watchPresses } from '../lib/logic/last-press';
	import { placeOf } from '../lib/logic/recent';
	import { startsTyping } from '../lib/logic/writing';
	import { channelPath, dmPath, parseRoute } from '../lib/logic/routes';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const app = new AppState(createBackend());
	provideApp(app);

	onMount(() => watchPresses(window));
	onMount(() => keepPage(window));
	onMount(() => {
		// The mock build lets the browser tests reach the state (opening a profile directly).
		if (import.meta.env.VITE_BACKEND === 'mock') (window as unknown as { __app: AppState }).__app = app;
		app.applyTheme();
		const stopPwa = app.pwa.start();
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
		const onLook = () => app.attend(document.visibilityState === 'visible' && document.hasFocus());
		onLook();
		window.addEventListener('focus', onLook);
		window.addEventListener('blur', onLook);
		document.addEventListener('visibilitychange', onLook);
		// A click on a push notification, from the service worker: the path to open.
		const onWorker = (e: MessageEvent) => {
			if (e.data?.type === 'OPEN_URL' && typeof e.data.url === 'string') void goto(e.data.url);
		};
		navigator.serviceWorker?.addEventListener('message', onWorker);
		void app.prefs.refreshPush();
		// The way back from the identity provider finishes the sign-in itself; in a step-up
		// popup it must not start a second chat client on the same keys.
		if (parseRoute(location.pathname).kind !== 'callback') void app.init();
		return () => {
			stopPwa();
			mq.removeEventListener('change', onChange);
			window.removeEventListener('harmony:open', onOpen);
			window.removeEventListener('focus', onLook);
			window.removeEventListener('blur', onLook);
			document.removeEventListener('visibilitychange', onLook);
			navigator.serviceWorker?.removeEventListener('message', onWorker);
		};
	});

	// The main chat is the page; going somewhere replaces a place of the browser's history, or
	// adds one (back and forward are the browser's own, see `NavState`).
	app.lanes.navigate = (path, replace) => {
		if (replace) app.nav.replaceNext();
		void goto(path, { replaceState: !!replace });
	};
	afterNavigate((nav) => {
		const url = nav.to?.url ?? page.url;
		app.nav.landed(url.pathname + url.search, nav.type === 'popstate' ? nav.delta : undefined);
	});
	$effect(() => {
		const r = parseRoute(page.url.pathname);
		app.lanes.enter(r.kind === 'channel' ? placeOf(r) : r.kind === 'dm' ? placeOf({ dmId: r.dmId }) : null);
		app.lanes.thread = r.kind === 'channel' ? page.url.searchParams.get('thread') : null;
	});

	// Ctrl+K: quick search; Alt+Left and Alt+Right are the browser's own back and forward.
	/** The conversation that was pressed last: with several beside each other, the one to write in. */
	let pressed: Element | null = null;
	const onpointerdowncapture = (e: PointerEvent) => (pressed = e.target instanceof Element ? e.target.closest('[data-pane]') : null);

	function onkeydown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k' && app.me) {
			e.preventDefault();
			if (document.querySelector('[data-passkey-gate]')) return;
			app.nav.searchOpen = !app.nav.searchOpen;
			return;
		}
		// A letter typed outside a field starts writing: the field takes the focus while the key is
		// down, and so gets the letter.
		const active = document.activeElement;
		if (app.me && startsTyping(e, { field: isField(active), overlay: overlayOpen() })) {
			const field = paneField(active) ?? paneField(pressed?.isConnected ? pressed : null) ?? document.querySelector<HTMLTextAreaElement>('.main textarea[data-composer]');
			if (field?.checkVisibility()) field.focus();
		}
	}

	// Send people to the right place for their auth state.
	$effect(() => {
		if (!app.ready) return;
		const route = parseRoute(page.url.pathname);
		if (route.kind === 'callback') return;
		// An invite of this server is shown before any sign-in (the invite page); one of another
		// server needs the sign-in first to be looked up.
		const public_ = route.kind === 'login' || (route.kind === 'invite' && !page.url.searchParams.has('host'));
		if (!app.me && !public_) {
			const back = route.kind === 'home' ? '' : `?next=${encodeURIComponent(page.url.pathname + page.url.search)}`;
			void goto('/login' + back, { replaceState: true });
		} else if (app.me && (route.kind === 'login' || route.kind === 'home')) {
			void goto('/channels/@me', { replaceState: true });
		}
	});
</script>

<svelte:window {onkeydown} {onpointerdowncapture} />
<svelte:head><title>Harmony</title></svelte:head>

<PwaBanner />
<ConfirmDialog />
{#if app.elsewhere}
	<ElsewhereScreen />
{:else if app.ready || parseRoute(page.url.pathname).kind === 'callback'}
	{@render children()}
	{#if app.me}
		<ProfileDialog />
		<ConfirmProfile />
		<StatusDialog />
		<ManageDialogs />
		<ChanPermsDialog />
		<CommunityScreen />
		<ModDialogs />
		<PersonaDialogs />
		<PrefsDialogs />
		<WayOutDialogs />
		<QuickSearch />
		<CommunityDialogs />
		<WriteDialog />
		<ThreadDialogs />
		<PasskeyGate />
		{#if app.devices.newWayUi.open}
			<NewWayDialog />
		{/if}
	{/if}
	{#if app.ready && app.devices.signedOutScreen}
		<SignedOutScreen />
	{:else if app.sessionEnded}
		<div class="toast ended" role="alert">
			<div>
				<p>{app.sessionEnded}</p>
				<p>
					Signing in again sets this browser up as a new device. To keep reading older messages, then approve it from
					another of your signed-in devices or enter your recovery code. Without either they cannot be read here any more.
				</p>
				{#if app.unsent().length > 0}
					<p>Messages that were not sent are lost when you sign in again.</p>
					<button class="btn" onclick={() => app.copyUnsent()}>Copy unsent messages</button>
				{/if}
			</div>
			<button class="btn primary" onclick={() => app.login(page.url.pathname + page.url.search)}>Sign in again</button>
		</div>
	{/if}
	<Toast />
{:else}
	<div class="splash" role="status">Harmonizing...</div>
{/if}

<style>
	/* The session is over: it stays until the user signs in again. */
	.toast {
		position: fixed;
		left: 50%;
		bottom: 88px;
		transform: translateX(-50%);
		z-index: 100;
		display: flex;
		align-items: center;
		gap: 12px;
		max-width: min(560px, calc(100vw - 32px));
		padding: 10px 14px;
		border-radius: var(--h-radius-md);
		background: var(--bg-raised, var(--bg-sidebar));
		color: var(--text);
		box-shadow: var(--shadow);
	}
	.ended p {
		margin: 0 0 8px;
	}
	.splash {
		display: grid;
		place-items: center;
		height: 100dvh;
		color: var(--text-muted);
	}
</style>
