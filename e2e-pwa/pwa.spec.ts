// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The installable app on a production build: manifest, service worker, offline shell, Cache Storage.
import { createServer } from 'node:http';
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';

async function controlled(page: Page) {
	await page.goto('/login');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

test('the manifest is linked and meets the installability requirements', async ({ page, request }) => {
	await page.goto('/login');
	const href = await page.locator('link[rel="manifest"]').getAttribute('href');
	expect(href).toBeTruthy();
	const res = await request.get(new URL(href!, page.url()).href);
	expect(res.ok()).toBe(true);
	const m = await res.json();
	expect(m.name).toBe('Harmony');
	expect(m.display).toBe('standalone');
	expect(m.start_url).toBeTruthy();
	expect(m.theme_color).toMatch(/^#/);
	expect(m.background_color).toMatch(/^#/);
	const sizes = m.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes}:${i.purpose ?? 'any'}`);
	for (const s of ['192x192:any', '512x512:any', '512x512:maskable']) expect(sizes).toContain(s);
	for (const icon of m.icons) {
		const r = await request.get(new URL(icon.src, res.url()).href);
		expect(r.ok()).toBe(true);
		expect(r.headers()['content-type']).toContain('image/png');
	}
});

test('offline reload shows the shell and the reconnect banner; back online clears it', async ({ page, context }) => {
	await controlled(page);
	await expect(page.getByRole('status').filter({ hasText: /offline/i })).toHaveCount(0);
	// A short loss is not told.
	await context.setOffline(true);
	await page.waitForTimeout(2000);
	await expect(page.getByRole('status').filter({ hasText: /offline/i })).toHaveCount(0);
	await context.setOffline(false);
	await context.setOffline(true);
	await page.reload();
	// The app itself ran from the cached shell (an error page would not set this title).
	await expect(page).toHaveTitle(/Harmony/);
	await expect(page.getByRole('status').filter({ hasText: /offline/i })).toBeVisible();
	await context.setOffline(false);
	await expect(page.getByRole('status').filter({ hasText: /offline/i })).toHaveCount(0);
});

test('a page is answered at once with the cached shell; what the server makes is not', async ({ page }) => {
	await controlled(page);
	// Mark the cached copy: only a page that comes from the cache has the mark.
	await page.evaluate(async () => {
		const name = (await caches.keys()).find((k) => k.startsWith('harmony-shell-'))!;
		const cache = await caches.open(name);
		const shell = (await cache.match('/', { ignoreVary: true }))!;
		const html = (await shell.text()).replace('<head>', '<head><meta name="from-cache">');
		await cache.put('/', new Response(html, { headers: shell.headers }));
	});
	const mark = page.locator('meta[name="from-cache"]');
	await page.goto('/channels/@me');
	await expect(mark).toHaveCount(1);
	await page.goto('/.well-known/nothing');
	await expect(mark).toHaveCount(0);
	// Where the server makes an account for an invite: "I am new here" leads there.
	await page.goto('/invite/abc');
	await expect(mark).toHaveCount(1);
	await page.goto('/invite/abc/signup');
	await expect(mark).toHaveCount(0);
});

test('Cache Storage holds only static app assets', async ({ page }) => {
	await controlled(page);
	await page.goto('/channels/@me').catch(() => {});
	const entries = await page.evaluate(async () => {
		const out: string[] = [];
		for (const name of await caches.keys())
			for (const req of await (await caches.open(name)).keys()) out.push(new URL(req.url).pathname);
		return out;
	});
	expect(entries.length).toBeGreaterThan(5);
	expect(entries).toContain('/manifest.webmanifest');
	for (const p of entries) {
		expect(p).not.toMatch(/^\/(api|auth|media|_matrix|ws)\b/);
		expect(p).toMatch(/^\/(_app\/|manifest\.webmanifest|icons\/|fonts\/|brand\/|robots\.txt|$)/);
	}
});

// Web Push (P2). Chromium cannot reach a push service in the test, so the page's `pushManager` is
// replaced by a fake one (no network: subscribe returns a fixed subscription); the service worker
// is real, and a push is delivered to it with the DevTools protocol (`ServiceWorker.deliverPushMessage`).
async function fakePushManager(page: Page, log: string[]) {
	await page.exposeFunction('__pushLog', (what: string) => log.push(what));
	await page.addInitScript(() => {
		// One subscription per service-worker registration (each has its own PushManager).
		const subs = new Map<unknown, object | null>();
		let n = 0;
		const make = (self: unknown) => ({
			endpoint: `https://push.example/e2e-${++n}`,
			toJSON: () => ({ endpoint: `https://push.example/e2e-${n}`, keys: { p256dh: 'cA', auth: 'YQ' } }),
			unsubscribe: async () => {
				subs.set(self, null);
				(window as unknown as { __pushLog(s: string): void }).__pushLog('unsubscribe');
				return true;
			}
		});
		const proto = PushManager.prototype as unknown as Record<string, unknown>;
		proto.getSubscription = async function (this: unknown) {
			return subs.get(this) ?? null;
		};
		proto.subscribe = async function (this: unknown, o: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) {
			(window as unknown as { __pushLog(s: string): void }).__pushLog(`subscribe ${o.userVisibleOnly} ${o.applicationServerKey.length}`);
			const sub = make(this);
			subs.set(this, sub);
			return sub;
		};
	});
}

test('Settings enables push, the worker shows a push, and signing out unsubscribes', async ({ page, context }) => {
	const log: string[] = [];
	const origin = `http://localhost:${process.env.PWA_PORT ?? 4174}`;
	await context.grantPermissions(['notifications'], { origin });
	await fakePushManager(page, log);
	await page.goto('/settings');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.reload();
	await page.waitForFunction(() => !!navigator.serviceWorker.controller);
	await expect(page.getByText('Notifications are off for this device')).toBeVisible();
	await page.getByRole('button', { name: 'Enable notifications on this device' }).click();
	await expect(page.getByText('Notifications are on for this device')).toBeVisible();
	expect(log).toContain('subscribe true 65');

	// Deliver a push to the real worker.
	const cdp = await context.newCDPSession(page);
	const regs: string[] = [];
	cdp.on('ServiceWorker.workerRegistrationUpdated', (e) =>
		e.registrations.forEach((r: { registrationId: string; scopeURL: string }) => {
			if (r.scopeURL === `${origin}/`) regs.push(r.registrationId);
		})
	);
	await cdp.send('ServiceWorker.enable');
	await expect.poll(() => regs.length).toBeGreaterThan(0);
	await cdp.send('ServiceWorker.deliverPushMessage', {
		origin: new URL(page.url()).origin,
		registrationId: regs[0],
		data: JSON.stringify({ v: 1, kind: 'mention', community_id: 'g1', channel_id: 'c1', text: 'must not show' })
	});
	await expect
		.poll(() =>
			page.evaluate(async () => {
				const reg = await navigator.serviceWorker.ready;
				return (await reg.getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, url: n.data?.url }));
			})
		)
		.toEqual([{ title: 'You were mentioned', body: 'Open Harmony to read it.', tag: 'c1', url: '/channels/g1/c1' }]);

	await page.getByRole('button', { name: 'Sign out', exact: true }).click();
	await expect.poll(() => log).toContain('unsubscribe');
});

test('push is registered at every server the account is on, one worker registration each, and sign-out removes them', async ({ page, context }) => {
	const log: string[] = [];
	const origin = `http://localhost:${process.env.PWA_PORT ?? 4174}`;
	await context.grantPermissions(['notifications'], { origin });
	await fakePushManager(page, log);
	await page.goto('/settings');
	await page.evaluate(() => navigator.serviceWorker.ready);
	await page.reload();
	await page.waitForFunction(() => !!navigator.serviceWorker.controller);
	const scopes = () => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname).sort());
	expect(await scopes()).toEqual(['/']);
	await page.getByRole('button', { name: 'Enable notifications on this device' }).click();
	await expect(page.getByText('Notifications are on for this device')).toBeVisible();
	// The mock account also has a community on b.mock.test: its own registration and subscription.
	await expect.poll(scopes).toEqual(['/', '/push/b.mock.test/']);
	await expect.poll(() => log.filter((l) => l.startsWith('subscribe')).length).toBe(2);

	// The worker of the other server shows its pushes; without a session it can say only the kind.
	const cdp = await context.newCDPSession(page);
	let id = '';
	cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => {
		for (const r of e.registrations) if (r.scopeURL === `${origin}/push/b.mock.test/`) id = r.registrationId;
	});
	await cdp.send('ServiceWorker.enable');
	await expect.poll(() => id).not.toBe('');
	await cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId: id, data: JSON.stringify({ v: 1, kind: 'message', community_id: 'g2', channel_id: 'c9' }) });
	await expect
		.poll(() => page.evaluate(async () => (await (await navigator.serviceWorker.getRegistration('/push/b.mock.test/'))!.getNotifications()).map((n) => [n.title, n.body])))
		.toEqual([['New message', 'Open Harmony to read it.']]);

	await page.getByRole('button', { name: 'Sign out', exact: true }).click();
	await expect.poll(() => log.filter((l) => l === 'unsubscribe').length).toBe(2);
	await expect.poll(scopes).toEqual(['/']);
});

/** A server in front that serves the build as another version once `next` is called: Playwright does
 * not route what the browser fetches to look for an update. `extra` is added to the worker. */
async function versions(extra = '') {
	const upstream = `http://localhost:${process.env.PWA_PORT ?? 4174}`;
	const built = ((await (await fetch(`${upstream}/_app/version.json`)).json()) as { version: string }).version;
	let n = 0;
	const served = () => (n ? `${built}${n}` : built);
	const front = createServer(async (req, res) => {
		const from = await fetch(upstream + req.url);
		const type = from.headers.get('content-type') ?? '';
		const body = Buffer.from(await from.arrayBuffer());
		res.writeHead(from.status, { 'content-type': type, 'cache-control': 'no-cache' });
		const worker = req.url === '/service-worker.js';
		if (!worker && !type.includes('html')) return void res.end(body);
		res.end(body.toString().replaceAll(built, served()) + (worker ? extra : ''));
	});
	await new Promise<void>((done) => front.listen(0, 'localhost', done));
	return {
		origin: `http://localhost:${(front.address() as { port: number }).port}`,
		served,
		next: () => void n++,
		close: () => (front.closeAllConnections(), front.close())
	};
}

test('Reload works in both tabs, and a new version is taken at the next start', async ({ context, page }) => {
	const { origin, next, close } = await versions();
	const open = async (p: Page) => {
		await p.goto(`${origin}/login`);
		await p.waitForFunction(() => !!navigator.serviceWorker.controller);
	};
	const update = async (p: Page) => {
		next();
		await p.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())!.update()));
	};
	const loads = (p: Page) => p.evaluate(() => performance.timeOrigin);
	const waits = (p: Page) => p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())!.waiting);
	const reload = (p: Page) => p.getByRole('button', { name: 'Reload' });

	await open(page);
	const other = await context.newPage();
	await open(other);
	await update(page);
	await expect(reload(page)).toBeVisible();
	await expect(reload(other)).toBeVisible();
	for (const p of [page, other]) {
		const before = await loads(p);
		await reload(p).click();
		await expect.poll(() => loads(p).catch(() => before)).not.toBe(before);
		await expect(p).toHaveTitle(/Harmony/);
		await expect(reload(p)).toHaveCount(0);
	}
	await other.close();

	// Pressing nothing: closed and opened again.
	await expect(page.getByText('Weekend build crew').first()).toBeVisible();
	await page.waitForTimeout(1000);
	await update(page);
	await expect(reload(page)).toBeVisible();
	await page.goto(`${origin}/login`);
	await expect.poll(() => waits(page).catch(() => true)).toBe(false);
	await expect(reload(page)).toHaveCount(0);
	close();
});

// A browser lets a new version take over only when the old worker has nothing under way, which on a
// phone can take minutes. Reload must bring the new version also then, and end the offer of it.
test('Reload brings the new version also while the old worker is kept busy', async ({ page }) => {
	test.setTimeout(60_000);
	const { origin, served, next, close } = await versions("\nself.addEventListener('message', (e) => e.data === 'BUSY' && e.waitUntil(new Promise(() => {})));");
	const shown = () => page.locator('meta[name="version"]').getAttribute('content').catch(() => null);
	const reload = page.getByRole('button', { name: 'Reload' });

	await page.goto(`${origin}/login`);
	await page.waitForFunction(() => !!navigator.serviceWorker.controller);
	expect(await shown()).toBe(served());
	await page.evaluate(() => navigator.serviceWorker.controller!.postMessage('BUSY'));
	next();
	await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())!.update()));
	await expect(reload).toBeVisible();
	await reload.click();
	await expect.poll(shown, { timeout: 10_000 }).toBe(served());
	expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())!.waiting), 'the old worker is still there').toBe(true);
	await page.waitForTimeout(2000);
	await expect(reload).toHaveCount(0);
	close();
});
