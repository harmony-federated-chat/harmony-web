// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// One's own status, the place in a channel and the search (U15, U9, U18), on the real backend.
import { deflateSync } from 'node:zlib';
import { expect, type Page, type WebSocketRoute } from '@playwright/test';
import { test } from './csp';
import { fromCommunityMenu, composer, device, person, slow } from './helpers';

async function createCommunity(page: Page, name: string) {
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill(name);
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
}

async function createChannel(page: Page, name: string, kind?: 'Voice', category?: string) {
	await fromCommunityMenu(page, 'Create a channel');
	const dialog = page.getByRole('dialog', { name: 'New channel' });
	if (kind) await dialog.getByRole('button', { name: kind, exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
	if (category) await dialog.getByLabel('Category').selectOption({ label: category });
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	const made = kind ? page.getByRole('button', { name: `Join voice channel ${name}` }) : page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: new RegExp(`^${name}`) });
	await expect(made).toBeVisible();
}

/** Loses what the server says about who is online, as a connection may: then only the member
 * lists speak of it, and they do not know. Returns how many were lost. */
async function losePresence(page: Page) {
	const lost = { count: 0 };
	await page.routeWebSocket(/.*/, (ws) => {
		const server = ws.connectToServer();
		server.onMessage((message) => {
			const text = message.toString();
			if (!text.includes('presence.update')) return ws.send(message);
			const kept = typeof message === 'string' ? text.split('\n').filter((line) => !line.includes('presence.update')) : [];
			lost.count++;
			if (kept.length) ws.send(kept.join('\n'));
		});
	});
	return lost;
}

test('the corner keeps the chosen status while a community of one grows', async ({ browser }) => {
	const { context, page } = await device(browser, person('abel').id);
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const lost = await losePresence(page);
	await page.reload();
	const status = page.getByRole('combobox', { name: 'Your status' });
	await createCommunity(page, 'Alone');
	await page.getByRole('button', { name: '+ New category' }).click();
	const category = page.getByRole('dialog', { name: 'New category' });
	await category.getByRole('textbox').fill('Things');
	await category.getByRole('button', { name: 'Create', exact: true }).click();
	await createChannel(page, 'talk', 'Voice');
	await page.waitForTimeout(1500);
	expect(lost.count).toBeGreaterThan(0);
	await expect(status).toHaveValue('online');
	await status.selectOption('dnd');
	await createChannel(page, 'quiet');
	await page.waitForTimeout(1500);
	await expect(status).toHaveValue('dnd');
	await context.close();
});

test('a dragged voice order stays after a reload, and nothing else moves', async ({ browser }) => {
	const { context, page } = await device(browser, person('odin').id);
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await createCommunity(page, 'Ordered');
	await page.getByRole('button', { name: '+ New category' }).click();
	const dialog = page.getByRole('dialog', { name: 'New category' });
	await dialog.getByRole('textbox').fill('Rooms');
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	await createChannel(page, 'talk', undefined, 'Rooms');
	await createChannel(page, 'one', 'Voice', 'Rooms');
	await createChannel(page, 'two', 'Voice', 'Rooms');
	const list = page.getByRole('group', { name: 'Channels' });
	const voice = list.getByRole('button', { name: /^Join voice channel/ });
	const row = (name: string) => list.getByRole('button', { name: `Join voice channel ${name}` });
	// What the server says of the community: a voice channel's category does not show in the list.
	const reload = async () => {
		// Away first: an answer to the page being left has no body to read any more.
		const here = page.url();
		await page.goto('about:blank');
		const answer = page.waitForResponse((r) => r.request().method() === 'GET' && /\/communities\/[^/?]+$/.test(r.url()));
		await page.goto(here);
		const view: { channels: { name: string; parent_id?: string | null }[] } = await (await answer).json();
		await expect(voice).toHaveCount(2);
		return Object.fromEntries(view.channels.map((c) => [c.name, c.parent_id ?? null]));
	};
	const parents = await reload();
	expect(parents.one).not.toBeNull();
	expect(parents.two).toBe(parents.one);
	const text = await list.getByRole('link').allInnerTexts();
	await expect(voice).toHaveText(['one', 'two']);

	const saved = page.waitForResponse((r) => r.url().endsWith('/channels/positions'));
	await row('two').dragTo(row('one'), { targetPosition: { x: 40, y: 3 } });
	expect((await saved).ok()).toBe(true);

	expect(await reload()).toEqual(parents);
	await expect(voice).toHaveText(['two', 'one']);
	expect(await list.getByRole('link').allInnerTexts()).toEqual(text);
	await context.close();
});

/** A grey PNG of the given size. */
function png(width: number, height: number) {
	const crc = (data: Buffer) => {
		let c = ~0;
		for (const byte of data) {
			c ^= byte;
			for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
		}
		return ~c >>> 0;
	};
	const chunk = (type: string, data: Buffer) => {
		const out = Buffer.alloc(data.length + 12);
		out.writeUInt32BE(data.length, 0);
		out.write(type, 4, 'latin1');
		data.copy(out, 8);
		out.writeUInt32BE(crc(out.subarray(4, data.length + 8)), data.length + 8);
		return out;
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 0], 8);
	const rows = Buffer.alloc((width + 1) * height, 128);
	for (let y = 0; y < height; y++) rows[y * (width + 1)] = 0;
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** How far the list is from its end. */
const below = (page: Page) => page.getByRole('log').evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);
const atEnd = (page: Page) => expect.poll(() => below(page)).toBeLessThan(2);
const top = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text }).evaluate((el) => Math.round(el.getBoundingClientRect().top));

test('the reader at the newest message stays there, and one further up is not moved', async ({ browser }) => {
	const { context, page } = await device(browser, person('birk').id);
	await createCommunity(page, 'Reading');
	const log = page.getByRole('log');
	for (let i = 1; i <= 8; i++) await slow(page, `line ${i}`);
	for (let i = 1; i <= 3; i++) {
		await page.locator('input[type=file]').setInputFiles({ name: `picture${i}.png`, mimeType: 'image/png', buffer: png(800, 600) });
		await slow(page, `with picture ${i}`);
		await atEnd(page);
	}
	await slow(page, 'the last words');

	// A channel opens at the newest message, pictures and all.
	await page.reload();
	await expect(log.getByRole('img', { name: 'picture3.png' })).toBeVisible();
	await expect(log.getByRole('img', { name: 'picture1.png' })).toBeVisible();
	await atEnd(page);

	// A lower window, a taller text field and a reaction keep it there.
	const size = page.viewportSize()!;
	await page.setViewportSize({ width: size.width, height: size.height - 250 });
	await atEnd(page);
	await composer(page).fill('one\ntwo\nthree\nfour\nfive\nsix');
	await atEnd(page);
	await composer(page).fill('');
	const last = page.getByRole('article').filter({ hasText: 'the last words' });
	await last.hover();
	await last.getByRole('button', { name: /^React with/ }).first().click();
	await expect(last.getByRole('list', { name: 'Reactions' })).toBeVisible();
	await atEnd(page);

	// Scrolled up: a change of size above, below or around does not move what is read.
	await log.hover();
	await page.mouse.wheel(0, -700);
	await expect.poll(() => below(page)).toBeGreaterThan(300);
	await page.waitForTimeout(500);
	const read = await log.evaluate((el) => {
		const view = el.getBoundingClientRect().top;
		const first = [...el.querySelectorAll('.msg')].find((a) => a.getBoundingClientRect().top >= view)!;
		return first.textContent!.match(/line \d|with picture \d/)![0];
	});
	const before = await top(page, read);
	await log.getByRole('article').filter({ hasText: 'line 1' }).evaluate((el) => ((el as HTMLElement).style.paddingBottom = '200px'));
	// (A pixel of rounding.)
	const moved = async () => Math.abs((await top(page, read)) - before);
	await expect.poll(moved).toBeLessThanOrEqual(1);
	await page.setViewportSize(size);
	await composer(page).fill('one\ntwo\nthree');
	await page.waitForTimeout(500);
	expect(await moved()).toBeLessThanOrEqual(1);

	// Older messages load above without moving what is read.
	await composer(page).fill('');
	for (let i = 1; i <= 34; i++) await slow(page, `more ${i}`);
	await page.reload();
	await expect(log.getByText('more 34')).toBeVisible();
	await atEnd(page);
	await expect(log.getByRole('button', { name: 'Load older messages' })).toBeAttached();
	await log.hover();
	// Near the top, where the next page is asked for.
	// The topmost loaded message loses its name line when older ones of the same person come above,
	// so the next one is measured. All in one go: the page may load at once, and a message drawn
	// anew in between has no place.
	const reading = await log.evaluate((el) => {
		el.scrollTop = 100;
		const view = el.getBoundingClientRect().top;
		const first = [...el.querySelectorAll('.msg')].findIndex((a) => a.getBoundingClientRect().top >= view);
		const read = el.querySelectorAll('.msg')[first + 1];
		return { id: read.id, top: read.getBoundingClientRect().top };
	});
	await expect(log.getByText('line 1', { exact: true })).toBeAttached();
	await page.waitForTimeout(500);
	const now = await page.evaluate((id) => document.getElementById(id)!.getBoundingClientRect().top, reading.id);
	expect(Math.abs(now - reading.top)).toBeLessThanOrEqual(1);
	await context.close();
});

test('the search finds loaded messages and goes to them, at desktop and phone size', async ({ browser }) => {
	const { context, page } = await device(browser, person('cora').id);
	await createCommunity(page, 'Kitchen');
	await slow(page, 'the word is Sult, <b>bold</b> or not');
	for (let i = 1; i <= 12; i++) await slow(page, `filler ${i}`);
	await createChannel(page, 'other');
	await expect(page.getByRole('heading', { name: /other/ }).first()).toBeVisible();

	const heard: string[] = [];
	page.on('console', (m) => heard.push(m.text()));
	page.on('request', (r) => heard.push(r.url() + (r.postData() ?? '')));
	page.on('websocket', (ws) => ws.on('framesent', (f) => heard.push(f.payload.toString())));
	// A window so low that the message is out of sight at the newest one.
	await page.setViewportSize({ width: 1280, height: 320 });
	await createChannel(page, 'third');
	await page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: /^general/ }).click();
	await expect(page.getByRole('log').getByText('filler 12')).toBeInViewport();
	await expect(page.getByRole('log').getByText('the word is Sult')).not.toBeInViewport();
	await page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: /^other/ }).click();
	await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible();
	await page.keyboard.press('Control+k');
	const search = page.getByRole('dialog', { name: 'Search' });
	await expect(search.getByText('Searches the messages loaded on this device.')).toBeVisible();
	const field = search.getByRole('combobox', { name: 'Search messages and channels' });
	await field.fill('sult');
	const hit = search.getByRole('option').filter({ hasText: 'the word is' });
	await expect(hit).toContainText('cora Test · #general');
	await expect(hit.locator('mark')).toHaveText('Sult');
	await expect(search.locator('b')).toHaveCount(0);
	// A screen reader hears the choice, and Enter that ends a composed word picks nothing.
	await expect(field).toHaveAttribute('aria-activedescendant', (await hit.getAttribute('id'))!);
	await field.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
	await page.waitForTimeout(300);
	await expect(search).toBeVisible();
	await field.press('Enter');
	await expect(search).toHaveCount(0);
	await expect(page.getByRole('log').getByText('the word is Sult')).toBeInViewport();
	expect(heard.filter((h) => /sult/i.test(h))).toEqual([]);
	expect(page.url()).not.toMatch(/sult/i);

	// The phone's search, from the menu, finds and shows the same, and goes there too.
	await page.setViewportSize({ width: 390, height: 800 });
	await page.getByRole('button', { name: 'Open navigation' }).click();
	await page.locator('.nav').getByRole('button', { name: 'Search', exact: true }).click();
	const tab = page.getByRole('region', { name: 'Search' });
	await tab.getByRole('searchbox', { name: 'Search messages and channels' }).fill('sult');
	await expect(tab.getByText('Searches the messages loaded on this device.')).toBeVisible();
	await expect(tab.locator('mark')).toHaveText('Sult');
	await tab.getByRole('button', { name: /the word is/ }).click();
	await expect(page.getByRole('log').getByText('the word is Sult')).toBeInViewport();
	await context.close();
});

test('who chose Invisible stays offline for others, also after the connection was lost', async ({ browser }) => {
	test.setTimeout(180_000);
	const a = await device(browser, person('edda').id);
	await expect(a.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	// The first one's way to the server, to be cut.
	const open: { app: WebSocketRoute; server: WebSocketRoute }[] = [];
	let sockets = 0;
	let down = false;
	await a.context.routeWebSocket(/\/\.p2\/core\/v1\/gateway/, (app) => {
		if (down) return void app.close({ code: 4000, reason: 'down for the test' });
		const server = app.connectToServer();
		sockets++;
		open.push({ app, server });
		app.onMessage((m) => server.send(m));
		server.onMessage((m) => app.send(m));
	});
	await a.page.reload();
	await createCommunity(a.page, 'Hidden');
	await a.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a.page.getByLabel('Invite link').inputValue();
	await a.page.keyboard.press('Escape');
	const b = await device(browser, person('falk').id);
	await expect(b.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await b.page.goto(invite);
	await b.page.getByRole('button', { name: 'Accept invite' }).click();
	const seen = (status: string) => b.page.getByRole('button', { name: `edda Test, ${status}, open profile` });
	await expect(seen('online')).toBeVisible();

	const status = a.page.getByRole('combobox', { name: 'Your status' });
	await status.selectOption('offline');
	await expect(seen('offline')).toBeVisible();

	down = true;
	for (const s of open.splice(0)) {
		await s.app.close({ code: 4010, reason: 'cut by the test' });
		await s.server.close({ code: 4000, reason: 'cut by the test' });
	}
	const before = sockets;
	await a.page.waitForTimeout(1000);
	down = false;
	await expect.poll(() => sockets, { timeout: 60_000 }).toBeGreaterThan(before);
	await a.page.waitForTimeout(4000);
	await expect(seen('offline')).toBeVisible();
	await expect(status).toHaveValue('offline');
	await a.context.close();
	await b.context.close();
});
