// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What a push shows while the app is closed: the service worker reads the encrypted message with
// what this device stored (harmony-chat §2.21.5), changes nothing, and shows the kind alone when it
// cannot. The browser's DevTools deliver the push; no push service takes part.

import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { device, person, send, timeline } from './helpers';

// The headless shell never grants the notification permission; the full browser does.
test.use({ channel: 'chromium' });

const PRESENT = { title: 'New message', body: 'Open Harmony to read it.' };

/** Everything in the app's database, to compare. */
const database = (page: Page) =>
	page.evaluate(async () => {
		const db = await new Promise<IDBDatabase>((ok, fail) => {
			const open = indexedDB.open('harmony');
			open.onsuccess = () => ok(open.result);
			open.onerror = () => fail(open.error);
		});
		const all: Record<string, string> = {};
		for (const name of ['records', 'keys']) {
			const store = db.transaction(name).objectStore(name);
			const [keys, values] = await Promise.all([store.getAllKeys(), store.getAll()].map((r) => new Promise<unknown[]>((ok) => (r.onsuccess = () => ok(r.result as unknown[])))));
			keys.forEach((k, i) => (all[`${name}/${k}`] = JSON.stringify(values[i], (_, v) => (v instanceof ArrayBuffer ? [...new Uint8Array(v)] : ArrayBuffer.isView(v) ? [...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)] : v))));
		}
		db.close();
		return all;
	});

const shown = (page: Page) =>
	page.evaluate(async () => {
		const reg = (await navigator.serviceWorker.getRegistration('/'))!;
		return (await reg.getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, url: n.data?.url }));
	});

async function worker(page: Page): Promise<(payload: object) => Promise<void>> {
	const cdp: CDPSession = await page.context().newCDPSession(page);
	const origin = new URL(page.url()).origin;
	let id = '';
	cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => {
		for (const r of e.registrations) if (r.scopeURL === `${origin}/` && !r.isDeleted) id = r.registrationId;
	});
	await cdp.send('ServiceWorker.enable');
	await expect.poll(() => id).not.toBe('');
	return async (payload) => {
		await cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId: id, data: JSON.stringify({ v: 1, ...payload }) });
	};
}

/** Sends, and waits until the server has it. */
async function sent(page: Page, text: string, seen = text) {
	await send(page, text);
	await expect(timeline(page).getByText(seen)).toBeVisible();
	await expect(timeline(page).locator('.msg.pending')).toHaveCount(0);
}

/** Leaves the app; the page stays at a picture of the same origin, to look from. */
const closeApp = (page: Page) => page.goto('/icons/icon-192.png');

async function choose(page: Page, label: string) {
	await page.goto('/settings');
	await page.getByRole('radio', { name: label }).check();
	// A reload right away would cut the writing short.
	await page.waitForTimeout(500);
	await page.reload();
	await expect(page.getByRole('radio', { name: label })).toBeChecked();
	await closeApp(page);
}

test('a push shows who wrote and what, by the choice of the device, and nothing after the sign-out', async ({ browser }) => {
	const [writer, reader] = [person('runa'), person('stig')];
	const a = await device(browser, writer.id);
	await expect(a.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await a.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a.page.getByLabel('Community name').fill('Garden');
	await a.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const url = a.page.url();
	const [community_id, channel_id] = new URL(url).pathname.split('/').slice(2);
	const push = { kind: 'message', community_id, channel_id };
	await a.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a.page.getByLabel('Invite link').inputValue();
	await a.page.keyboard.press('Escape');

	const b = await device(browser, reader.id);
	await b.context.grantPermissions(['notifications']);
	b.context.on('serviceworker', (w) => w.on('console', (m) => console.log(`[worker] ${m.text()}`)));
	for (const w of b.context.serviceWorkers()) w.on('console', (m) => console.log(`[worker] ${m.text()}`));
	// Subscribed, as far as the settings can tell: there is no push service here.
	await b.context.addInitScript(() => {
		PushManager.prototype.getSubscription = async () => ({ endpoint: 'https://push.example/x', toJSON: () => ({ keys: { p256dh: '', auth: '' } }), unsubscribe: async () => true }) as unknown as PushSubscription;
	});
	await expect(b.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await b.page.goto(invite);
	await b.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(b.page).toHaveURL(url);
	await send(a.page, 'welcome');
	await expect(timeline(b.page).getByText('welcome')).toBeVisible();
	// Communities notify of mentions only, until told otherwise.
	await b.page.getByRole('button', { name: 'Menu of general' }).first().click({ force: true });
	await b.page.getByRole('menuitem', { name: 'Notifications...' }).click();
	const all = b.page.getByRole('dialog', { name: 'Notifications' }).getByRole('button', { name: 'All messages' });
	await all.click();
	await expect(all).toHaveAttribute('aria-pressed', 'true');
	await b.page.evaluate(async () => void (await navigator.serviceWorker.ready));
	await b.page.waitForTimeout(2000);

	await closeApp(b.page);
	const deliver = await worker(b.page);
	const before = await database(b.page);
	expect(Object.keys(before).some((k) => k.startsWith('records/engine/'))).toBe(true);

	await sent(a.page, 'the **gate** is ||open||', 'the gate is');
	await deliver(push);
	await expect.poll(() => shown(b.page), { timeout: 10_000 }).toHaveLength(1);
	const [first] = await shown(b.page);
	expect(first).toMatchObject({ tag: channel_id, url: new URL(url).pathname });
	expect(first.title).toMatch(/^#.+ - Garden$/);
	expect(first.body.startsWith(`${writer.name}: the gate is `)).toBe(true);
	expect(first.body).not.toContain('open');

	// The next one continues it, in the same notification.
	await sent(a.page, 'come in');
	await deliver(push);
	await expect.poll(async () => (await shown(b.page)).map((n) => n.body)).toEqual([`${first.body}\n${writer.name}: come in`]);

	// A channel that this device cannot read: the present text, beside it.
	await deliver({ ...push, channel_id: '01J00000000000000000000000' });
	await expect.poll(async () => (await shown(b.page)).find((n) => n.tag !== channel_id)).toMatchObject(PRESENT);
	expect(await database(b.page)).toEqual(before);

	await choose(b.page, 'Name only');
	// The app has marked nothing: the settings do not open the channel.
	await deliver(push);
	await expect.poll(async () => (await shown(b.page)).find((n) => n.tag === channel_id)).toMatchObject({ title: writer.name, body: 'New messages' });
	await choose(b.page, 'Nothing about it');
	await deliver(push);
	await expect.poll(async () => (await shown(b.page)).find((n) => n.tag === channel_id)).toMatchObject(PRESENT);
	await choose(b.page, 'Name and message');
	await deliver(push);
	await expect.poll(async () => (await shown(b.page)).find((n) => n.tag === channel_id)?.body).toContain('come in');

	// Signing out closes them, and leaves the worker nothing to read with.
	await b.page.goto('/settings');
	await b.page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Sign out' }).click();
	await b.page.getByRole('button', { name: 'Sign out anyway' }).click();
	await expect(b.page.getByRole('button', { name: /sign in/i }).first()).toBeVisible();
	await closeApp(b.page);
	expect(await shown(b.page)).toEqual([]);
	// What was told of is forgotten, with a mark of when, and the choice stays.
	const kept = () =>
		b.page.evaluate(async () => {
			const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok) => (r.onsuccess = () => ok(r.result)));
			const db = await done(indexedDB.open('harmony-push'));
			const keys = await done(db.transaction('settings').objectStore('settings').getAllKeys());
			db.close();
			return keys;
		});
	await expect.poll(kept).toEqual(['cleared', 'show']);
	await deliver(push);
	await expect.poll(() => shown(b.page)).toEqual([{ ...PRESENT, tag: channel_id, url: new URL(url).pathname }]);
});
