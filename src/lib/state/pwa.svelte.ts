// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

/** The browser's install prompt event (not in the DOM typings). */
export interface InstallEvent {
	preventDefault(): void;
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** The installable-app state: the network, the install prompt and a waiting new version. */
export class Pwa {
	online = $state(true);
	updateReady = $state(false);
	private installEvent = $state<InstallEvent | null>(null);
	private worker: { postMessage(m: unknown): void } | null = null;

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
	waiting(worker: { postMessage(m: unknown): void }) {
		this.worker = worker;
		this.updateReady = true;
	}

	/** Activates the waiting version, then `reload` (once it has taken control). */
	applyUpdate(reload: () => void) {
		if (!this.worker) return;
		navigator.serviceWorker?.addEventListener('controllerchange', reload, { once: true });
		this.worker.postMessage({ type: 'SKIP_WAITING' });
	}

	/** Wires the browser events; returns the cleanup. Call once, from the root layout. */
	start(): () => void {
		this.online = navigator.onLine;
		const on = () => this.setOnline(true);
		const off = () => this.setOnline(false);
		const install = (e: Event) => this.captureInstall(e as unknown as InstallEvent);
		const installed = () => (this.installEvent = null);
		window.addEventListener('online', on);
		window.addEventListener('offline', off);
		window.addEventListener('beforeinstallprompt', install);
		window.addEventListener('appinstalled', installed);
		const sw = navigator.serviceWorker;
		if (sw) {
			void sw.getRegistration().then((reg) => {
				if (!reg) return;
				if (reg.waiting && sw.controller) this.waiting(reg.waiting);
				const watch = (next: ServiceWorker | null) =>
					next?.addEventListener('statechange', () => {
						if (next.state === 'installed' && sw.controller) this.waiting(next);
					});
				// One that was on its way already when the page started, and those found later.
				watch(reg.installing);
				reg.addEventListener('updatefound', () => watch(reg.installing));
				// An open tab checks for a new version now and then.
				const timer = setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000);
				this.stopTimer = () => clearInterval(timer);
			});
		}
		return () => {
			window.removeEventListener('online', on);
			window.removeEventListener('offline', off);
			window.removeEventListener('beforeinstallprompt', install);
			window.removeEventListener('appinstalled', installed);
			this.stopTimer?.();
		};
	}
	private stopTimer: (() => void) | null = null;
}
