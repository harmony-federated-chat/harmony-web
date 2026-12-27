// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The phone screens on the mock backend: channel, thread, the Threads tab, the Search tab, and the
// composer above the on-screen keyboard (emulated by shrinking the viewport).
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const tab = (page: Page, name: string) => tabs(page).getByRole('button', { name, exact: true });

async function shot(page: Page, info: { project: { name: string } }, name: string) {
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
}

async function noOverflow(page: Page) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function openChannel(page: Page) {
	await page.goto('/channels/@me');
	await expect(tabs(page)).toBeVisible();
	await tab(page, 'Communities').click();
	await page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: /general/ }).first().click();
	// The history is there: what is sent before it would be replaced by it.
	await expect(page.getByRole('log').locator('.msg').first()).toBeVisible();
}

async function send(page: Page, placeholder: RegExp | string, text: string) {
	const box = page.getByRole('textbox', { name: placeholder });
	await box.fill(text);
	await box.press('Enter');
}

/** Sends a message in the channel and starts a thread from it; leaves the thread screen open. */
async function startThread(page: Page, text: string, name: string) {
	await send(page, /Message #/, text);
	const msg = page.getByRole('log').locator('.msg', { hasText: text });
	await expect(msg).toBeVisible();
	await msg.getByRole('button', { name: 'Start thread' }).dispatchEvent('click');
	await page.getByRole('textbox', { name: 'Thread name' }).fill(name);
	await page.getByRole('dialog', { name: 'Start a thread' }).getByRole('button', { name: /start|create/i }).click();
	await expect(page).toHaveURL(/\?thread=/);
}

test('the channel header: back, name, online count, threads, search', async ({ page }, info) => {
	await openChannel(page);
	const header = page.locator('.chat .main > header');
	await expect(header.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(header.getByRole('button', { name: 'Back' })).toBeVisible();
	await expect(header.getByText(/\d+ online/)).toBeVisible();
	for (const name of ['Threads', 'Search']) {
		const box = await header.getByRole('button', { name, exact: true }).boundingBox();
		expect(box!.width, name).toBeGreaterThanOrEqual(44);
	}
	await noOverflow(page);
	await shot(page, info, 'w2-channel');
});

test('open a channel, send, open a thread and reply', async ({ page }, info) => {
	await openChannel(page);
	await send(page, /Message #/, 'hello from the phone');
	await expect(page.getByRole('log')).toContainText('hello from the phone');
	await startThread(page, 'let us plan the trip', 'Trip');
	const screen = page.getByRole('region', { name: 'Thread' });
	await expect(screen.getByRole('heading', { name: 'Trip' })).toBeVisible();
	// The starter is pinned at the top.
	await expect(screen.getByLabel('Thread starter')).toContainText('let us plan the trip');
	await send(page, 'Reply in thread', 'first reply');
	await expect(screen.getByRole('log')).toContainText('first reply');
	await expect(page.getByRole('log').first()).not.toContainText('first reply');
	await noOverflow(page);
	await shot(page, info, 'w2-thread');
	await screen.getByRole('button', { name: 'Back' }).click();
	await expect(screen).toBeHidden();
});

test('the Threads tab lists the threads of the community', async ({ page }, info) => {
	await openChannel(page);
	await startThread(page, 'topic for a thread', 'Listed thread');
	await tab(page, 'Threads').click();
	const view = page.getByRole('region', { name: 'Threads' });
	await expect(view.getByRole('button', { name: /Listed thread/ })).toBeVisible();
	await expect(view).toContainText('general');
	await noOverflow(page);
	await shot(page, info, 'w2-threads');
	await view.getByRole('button', { name: /Listed thread/ }).click();
	await expect(page.getByRole('region', { name: 'Thread' }).locator('header h2', { hasText: 'Listed thread' })).toBeVisible();
});

test('the Search tab finds a message and opens its channel', async ({ page }, info) => {
	await openChannel(page);
	await send(page, /Message #/, 'zebra crossing ahead');
	await expect(page.getByRole('log')).toContainText('zebra crossing');
	await tab(page, 'Communities').click();
	await tab(page, 'Search').click();
	const view = page.getByRole('region', { name: 'Search' });
	// What is listed changes only with the words, and a message still on its way is not listed.
	await expect(async () => {
		await view.getByRole('searchbox').fill('');
		await view.getByRole('searchbox').fill('zebra');
		await expect(view.getByRole('list', { name: 'Messages' })).toContainText('zebra crossing ahead', { timeout: 500 });
	}).toPass({ timeout: 10_000 });
	await noOverflow(page);
	await shot(page, info, 'w2-search');
	await view.getByRole('list', { name: 'Messages' }).getByRole('button').first().click();
	await expect(view).toBeHidden();
	await expect(page.getByRole('log')).toContainText('zebra crossing ahead');
});

test('the composer stays above the keyboard (the viewport shrinks)', async ({ page }, info) => {
	await openChannel(page);
	const { width, height } = page.viewportSize()!;
	await page.setViewportSize({ width, height: Math.round(height * 0.55) });
	const box = page.getByRole('textbox', { name: /Message #/ });
	await box.focus();
	const b = (await box.boundingBox())!;
	expect(b.y).toBeGreaterThanOrEqual(0);
	expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height);
	// The tab bar gives its row to the keyboard; the drawer is closed (not mid-slide), nothing scrolls sideways.
	await expect(tabs(page)).toBeHidden();
	await expect(page.locator('.nav')).toBeHidden();
	await expect(page.locator('.nav')).toHaveCSS('transform', /matrix\(1, 0, 0, 1, -\d+/);
	const w = page.viewportSize()!.width;
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
	const c = (await box.boundingBox())!;
	expect(c.x).toBeGreaterThanOrEqual(0);
	expect(c.x + c.width).toBeLessThanOrEqual(w);
	await shot(page, info, 'w2-keyboard');
	await page.setViewportSize({ width, height });
	await expect(tabs(page)).toBeVisible();
});

test('the pinned messages lane shows its header above the list', async ({ page }) => {
	await openChannel(page);
	await page.getByRole('button', { name: 'Pinned messages', exact: true }).click();
	const heading = page.getByRole('heading', { name: 'Pinned messages', level: 2 });
	await expect(heading).toBeVisible();
	const first = page.locator('aside.pins li').first();
	await expect(first).toBeVisible();
	const h = (await heading.boundingBox())!;
	const li = (await first.boundingBox())!;
	// The list starts below the lane header, never on top of it.
	expect(li.y).toBeGreaterThanOrEqual(h.y + h.height);
	await expect(page.locator('aside.pins')).not.toContainText('menu that appears when you point');
});

test('the composer fits the phone: send button inside', async ({ page }) => {
	await openChannel(page);
	const row = page.locator('.composer .row');
	const send = page.getByRole('button', { name: 'Send message' });
	const r = (await row.boundingBox())!;
	const b = (await send.boundingBox())!;
	expect(b.x + b.width).toBeLessThanOrEqual(r.x + r.width);
	// The one line of text stands level with the buttons, not at the bottom of the box.
	const field = page.getByRole('textbox', { name: /Message/ });
	for (const text of ['', 'Hello']) {
		await field.fill(text);
		const f = (await field.boundingBox())!;
		expect(Math.abs(f.y + f.height / 2 - (b.y + b.height / 2))).toBeLessThanOrEqual(1);
	}
	// Several lines grow upwards and the buttons stay at the last one.
	await field.fill('one\ntwo\nthree\nfour');
	const tall = (await row.boundingBox())!;
	const low = (await send.boundingBox())!;
	expect(tall.height).toBeGreaterThan(r.height + 20);
	expect(tall.y + tall.height - (low.y + low.height)).toBeLessThanOrEqual(r.y + r.height - (b.y + b.height) + 1);
});

test('follow-up messages sit one line apart, without blank lines', async ({ page }) => {
	await openChannel(page);
	const box = page.getByRole('textbox', { name: /Message/ });
	for (const t of ['one', 'two', 'three']) {
		await box.fill(t);
		await box.press('Enter');
	}
	const log = page.getByRole('log');
	const rows = ['one', 'two', 'three'].map((t) => log.locator('.msg').filter({ has: page.locator('.md', { hasText: new RegExp(`^\\s*${t}\\s*$`) }) }).last());
	await expect(rows[2]).toBeVisible();
	// Measured again until it holds: a sent message takes the place of the one being sent.
	await expect(async () => {
		const two = (await rows[1].boundingBox())!;
		const three = (await rows[2].boundingBox())!;
		// A one-line follow-up is about one line of text tall (24px plus a little padding).
		expect(three.y - two.y).toBeLessThan(34);
		expect(three.height).toBeLessThan(34);
	}).toPass({ timeout: 10_000 });
});

test('a DM header fits a phone screen: the title shrinks, the buttons stay inside', async ({ page }) => {
	await page.goto('/channels/@me');
	await expect(tabs(page)).toBeVisible();
	await tab(page, 'Messages').click();
	await page.getByRole('group', { name: 'Direct messages' }).getByRole('link').first().click();
	await expect(page.getByRole('log')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Start a call' })).toBeVisible();
	// The per-chat settings stay reachable on a phone.
	const more = page.getByRole('button', { name: 'Conversation menu' });
	await more.click();
	const receipts = page.getByRole('menuitemcheckbox', { name: /Read receipts:/ });
	await expect(receipts).toBeInViewport({ ratio: 1 });
	await noOverflow(page);
	await page.keyboard.press('Escape');
	await expect(receipts).toHaveCount(0);
	const header = page.locator('.chat .main > header');
	await expect(header).toBeVisible();
	expect(await header.evaluate((h) => h.scrollWidth <= h.clientWidth)).toBe(true);
	for (const b of await header.getByRole('button').all()) {
		if (!(await b.isVisible())) continue;
		const box = (await b.boundingBox())!;
		expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
	}
	await noOverflow(page);
});

test('two files under one id are both shown, and the conversation goes on', async ({ page }) => {
	await openChannel(page);
	const file = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(name) });
	await page.locator('input[type=file]').first().setInputFiles([file('same-id-1.txt'), file('same-id-2.txt')]);
	await send(page, /^Message/, 'two of them');
	const log = page.getByRole('log');
	await expect(log.getByText('same-id-1.txt')).toBeVisible();
	await expect(log.getByText('same-id-2.txt')).toBeVisible();
	await send(page, /^Message/, 'still here');
	await expect(log.getByText('still here')).toBeVisible();
});

test('a wide picture and a long link stay inside the messages', async ({ page }) => {
	await openChannel(page);
	const picture = await page.evaluate(() => {
		const c = document.createElement('canvas');
		c.width = 1200;
		c.height = 500;
		c.getContext('2d')!.fillRect(0, 0, 1200, 500);
		return c.toDataURL('image/png').split(',')[1];
	});
	await page.locator('input[type=file]').first().setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') });
	await send(page, /^Message/, `https://example.org/${'long'.repeat(60)}`);
	const log = page.getByRole('log');
	await expect(log.getByRole('button', { name: 'View wide.png' })).toBeVisible();
	const over = await page.locator('.scroller').first().evaluate((el) => el.scrollWidth - el.clientWidth);
	expect(over).toBe(0);
});

test('a file dropped on the conversation is attached, and one dropped elsewhere leaves the page alone', async ({ page }) => {
	await openChannel(page);
	const drag = (selector: string, type: string) =>
		page.evaluate(
			([selector, type]) => {
				const data = new DataTransfer();
				data.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' }));
				const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data });
				document.querySelector(selector)!.dispatchEvent(e);
				return e.defaultPrevented;
			},
			[selector, type]
		);
	const hint = page.getByText('Drop to attach');
	await expect(hint).toHaveCount(0);
	expect(await drag('.chat .main', 'dragover')).toBe(true);
	await expect(hint).toBeVisible();
	expect(await drag('.chat .main', 'dragleave')).toBe(false);
	await expect(hint).toHaveCount(0);
	await drag('.chat .main', 'dragover');
	expect(await drag('.chat .main', 'drop')).toBe(true);
	await expect(hint).toHaveCount(0);
	await expect(page.getByRole('list', { name: 'Attachments to send' })).toContainText('notes.txt');
	// The browser would open the file in place of the app.
	expect(await drag('body', 'drop')).toBe(true);
	await expect(page.getByRole('list', { name: 'Attachments to send' }).getByRole('listitem')).toHaveCount(1);
});

test('copying messages takes their text, not the buttons beside them', async ({ page }) => {
	await openChannel(page);
	const text = await page.evaluate(() => {
		const log = document.querySelector('[role="log"]')!;
		getSelection()!.selectAllChildren(log);
		return getSelection()!.toString();
	});
	const first = await page.getByRole('log').locator('.msg .text').first().innerText();
	expect(text).toContain(first.trim().split('\n')[0]);
	const buttons = await page.getByRole('log').locator('.msg .toolbar .emoji').evaluateAll((els) => [...new Set(els.map((e) => e.textContent!.trim()))].filter(Boolean));
	expect(buttons.length).toBeGreaterThan(0);
	const lines = text.split('\n').map((l) => l.trim());
	expect(buttons.filter((b) => lines.includes(b))).toEqual([]);
});

test('the picture of a community fills its tile in the rail', async ({ page }) => {
	await page.goto('/channels/@me');
	await tab(page, 'Communities').click();
	const tile = page.locator('.item:has(img.icon)').first();
	await expect(tile).toBeVisible();
	const [outer, inner] = [(await tile.boundingBox())!, (await tile.locator('img.icon').boundingBox())!];
	expect(inner.width).toBeCloseTo(outer.width, 0);
	expect(inner.height).toBeCloseTo(outer.height, 0);
});

test('the emoji picker fits the screen and leaves the keyboard down', async ({ page }, info) => {
	await openChannel(page);
	await page.getByRole('button', { name: 'Emoji and stickers' }).first().tap();
	const picker = page.getByRole('dialog', { name: /picker$/ });
	await expect(picker).toBeVisible();
	// A focused field is what brings the keyboard up.
	expect(await page.evaluate(() => document.activeElement?.tagName)).not.toMatch(/INPUT|TEXTAREA/);
	const { width, height } = page.viewportSize()!;
	// With the keyboard too, when one searches.
	for (const h of [height, Math.round(height * 0.55)]) {
		await page.setViewportSize({ width, height: h });
		await expect(async () => {
			const b = (await picker.boundingBox())!;
			expect(b.x).toBeGreaterThanOrEqual(0);
			expect(b.x + b.width).toBeLessThanOrEqual(width);
			expect(b.y).toBeGreaterThanOrEqual(0);
			expect(b.y + b.height).toBeLessThanOrEqual(h);
		}).toPass({ timeout: 5000 });
		await shot(page, info, `emoji-picker-${h}`);
	}
	await page.keyboard.press('Escape');
	await expect(picker).toBeHidden();
});

test('the picture viewer: zooms, and only a press outside the picture closes it', async ({ page }, info) => {
	await openChannel(page);
	const png = await page.evaluate(() => {
		const c = document.createElement('canvas');
		c.width = 1600;
		c.height = 1000;
		const g = c.getContext('2d')!;
		g.fillStyle = '#e8e4d8';
		g.fillRect(0, 0, 1600, 1000);
		g.fillStyle = '#245';
		for (let x = 0; x < 1600; x += 80) for (let y = (x / 80) % 2 ? 80 : 0; y < 1000; y += 160) g.fillRect(x, y, 80, 80);
		g.font = '40px sans-serif';
		g.fillStyle = '#c22';
		g.fillText('small print at real size', 600, 500);
		return c.toDataURL('image/png').split(',')[1];
	});
	await page.locator('input[type=file]').first().setInputFiles({ name: 'board.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
	await page.getByRole('textbox', { name: /^Message/ }).press('Enter');
	const thumb = page.getByRole('button', { name: 'View board.png' });
	const viewer = page.getByRole('dialog', { name: 'board.png' });
	const picture = viewer.getByRole('img', { name: 'board.png' });
	const percent = viewer.getByRole('button', { name: /fit to window/ });
	const width = async () => (await picture.boundingBox())!.width;

	await thumb.click();
	await expect(picture).toBeVisible();
	await expect(viewer.getByRole('button', { name: 'Close' })).toBeFocused();
	const screen = page.viewportSize()!.width;
	await expect.poll(width).toBeCloseTo(screen - 32, 0);
	const fitted = await percent.textContent();
	await noOverflow(page);
	await shot(page, info, 'viewer-fit');

	// Real pointers through the protocol: fingers, which Playwright's mouse is not.
	const cdp = await page.context().newCDPSession(page);
	const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) =>
		cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
	const tap = async (x: number, y: number) => {
		await touch('touchStart', [x, y]);
		await touch('touchEnd');
	};
	const at = (await picture.boundingBox())!;
	const cx = at.x + at.width / 2;
	const cy = at.y + at.height / 2;

	// A press on the picture does nothing; a double one goes to real size and back.
	await tap(cx, cy);
	await expect(viewer).toBeVisible();
	await page.waitForTimeout(400);
	await tap(cx, cy);
	await tap(cx, cy);
	await expect(percent).toHaveText('100%');
	await expect.poll(width).toBeCloseTo(1600, 0);
	await shot(page, info, 'viewer-zoomed');

	// One finger drags it, never past its edge; a drag that ends outside does not close.
	await touch('touchStart', [cx, cy]);
	await touch('touchMove', [cx + 100, cy]);
	await touch('touchMove', [cx + 5000, cy + 5000]);
	await touch('touchEnd');
	await expect.poll(async () => (await picture.boundingBox())!.x).toBeCloseTo(0, 0);
	await percent.click();
	await expect(percent).toHaveText(fitted!);
	await touch('touchStart', [cx, cy]);
	await touch('touchMove', [cx, at.y + at.height + 60]);
	await touch('touchEnd');
	await expect(viewer).toBeVisible();

	// Two fingers zoom, also when they start outside the picture.
	const below = at.y + at.height + 40;
	await touch('touchStart', [cx - 40, below], [cx + 40, below]);
	await touch('touchMove', [cx - 120, below], [cx + 120, below]);
	await touch('touchEnd');
	await expect.poll(width).toBeGreaterThan(at.width * 2);
	await expect(viewer).toBeVisible();

	await page.keyboard.press('0');
	await expect(percent).toHaveText(fitted!);
	await page.keyboard.press('+');
	await expect.poll(width).toBeCloseTo(at.width * 1.25, 0);
	await page.keyboard.press('-');
	await viewer.getByRole('button', { name: 'Zoom in' }).click();
	await expect.poll(width).toBeCloseTo(at.width * 1.25, 0);
	await page.mouse.move(cx, cy);
	await page.mouse.wheel(0, -50000);
	await expect(percent).toHaveText('800%');
	await page.keyboard.press('0');
	await expect(percent).toHaveText(fitted!);

	// Outside, on the dimmed area: closed, and the focus is back.
	await tap(cx, below);
	await expect(viewer).toHaveCount(0);
	await expect(thumb).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(picture).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(viewer).toHaveCount(0);
	await expect(thumb).toBeFocused();
});
