// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The browser's install prompt event (not in the DOM typings). */
export interface InstallEvent {
	preventDefault(): void;
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** A version of the service worker, as far as it is used here. */
interface Version {
	postMessage(m: unknown): void;
	state?: string;
}
interface Registration {
	waiting: Version | null;
	update(): Promise<unknown>;
}

/** How long the page waits for the new version to take control before it reloads anyway. */
const TAKE_OVER_MS = 3000;
/** How often an app that comes back to the screen looks for a new version at most. */
const LOOK_AGAIN_MS = 60 * 1000;

/** The installable-app state: the network, the install prompt and a waiting new version. */
export class Pwa {
	online = $state(true);
	updateReady = $state(false);
	private installEvent = $state<InstallEvent | null>(null);
	/** Reload was pressed; the page goes in a moment. */
	updating = $state(false);
	private worker: Version | null = null;
	private registration: Registration | null = null;
	private looked = 0;

	get canInstall() {
		return this.installEvent !== null;
	}

	setOnline(v: boolean) {
		this.online = v;
	}

	captureInstall(e: InstallEvent) {
		e.preventDefault();
		this.installEvent = e;
	}

	async install() {
		const e = this.installEvent;
		if (!e) return;
		this.installEvent = null;
		await e.prompt();
		await e.userChoice;
	}

	/** A new version is installed and waiting for the page to let it take over. */
	waiting(worker: Version) {
		this.worker = worker;
		this.updateReady = true;
	}

	/** Lets the waiting version take over, then `reload`: when it is in control, at once if it is
	 * already (another tab let it), and in any case soon. */
	applyUpdate(reload: () => void) {
		if (!this.worker || this.updating) return;
		this.updating = true;
		let gone = false;
		const go = () => {
			if (gone) return;
			gone = true;
			this.updating = false;
			reload();
		};
		// A newer one may have replaced the one that was announced.
		const next = this.registration?.waiting ?? ((this.worker.state ?? 'installed') === 'installed' ? this.worker : null);
		if (!next) return go();
		navigator.serviceWorker?.addEventListener('controllerchange', go, { once: true });
		setTimeout(go, TAKE_OVER_MS);
		next.postMessage({ type: 'SKIP_WAITING' });
	}

	/** The app just started and a version waits: it takes over now, before anything is begun here,
	 * unless Harmony is open in another tab too. The offer stays if that takes long. */
	private takeOverAtStart(next: Version, reload: () => void) {
		const until = Date.now() + TAKE_OVER_MS;
		navigator.serviceWorker.addEventListener('controllerchange', () => !this.updating && Date.now() < until && reload(), { once: true });
		next.postMessage({ type: 'SKIP_WAITING_IF_ALONE' });
	}

	/** Looks for a new version, not more often than each minute. */
	private look() {
		if (Date.now() - this.looked < LOOK_AGAIN_MS) return;
		this.looked = Date.now();
		void this.registration?.update().catch(() => {});
	}

	/** Wires the browser events; returns the cleanup. Call once, from the root layout. */
	start(reload: () => void = () => location.reload()): () => void {
		this.online = navigator.onLine;
		const on = () => this.setOnline(true);
		const off = () => this.setOnline(false);
		const install = (e: Event) => this.captureInstall(e as unknown as InstallEvent);
		const installed = () => (this.installEvent = null);
		// A phone puts the app to sleep instead of closing it, and timers sleep with it.
		const shown = () => document.visibilityState === 'visible' && this.look();
		document.addEventListener('visibilitychange', shown);
		window.addEventListener('online', on);
		window.addEventListener('offline', off);
		window.addEventListener('beforeinstallprompt', install);
		window.addEventListener('appinstalled', installed);
		const sw = navigator.serviceWorker;
		if (sw) {
			void sw.getRegistration().then((reg) => {
				if (!reg) return;
				this.registration = reg;
				this.looked = Date.now();
				if (reg.waiting && sw.controller) {
					this.waiting(reg.waiting);
					this.takeOverAtStart(reg.waiting, reload);
				}
				const watch = (next: ServiceWorker | null) =>
					next?.addEventListener('statechange', () => {
						if (next.state === 'installed' && sw.controller) this.waiting(next);
					});
				// One that was on its way already when the page started, and those found later.
				watch(reg.installing);
				reg.addEventListener('updatefound', () => watch(reg.installing));
				// An open tab checks for a new version now and then.
				const timer = setInterval(() => this.look(), 60 * 60 * 1000);
				this.stopTimer = () => clearInterval(timer);
			});
		}
		return () => {
			document.removeEventListener('visibilitychange', shown);
			window.removeEventListener('online', on);
			window.removeEventListener('offline', off);
			window.removeEventListener('beforeinstallprompt', install);
			window.removeEventListener('appinstalled', installed);
			this.stopTimer?.();
		};
	}
	private stopTimer: (() => void) | null = null;
}
