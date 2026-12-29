// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The phone shell on the mock backend: bottom tabs, drawers by tap and by swipe, no overflow.
import { expect, type Locator, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const tab = (page: Page, name: string) => tabs(page).getByRole('button', { name, exact: true });
const rail = (page: Page) => page.getByRole('navigation', { name: 'Communities' });

/** A finger swipe with real touch events (Chromium DevTools protocol). */
async function swipe(page: Page, from: [number, number], to: [number, number]) {
	const cdp = await page.context().newCDPSession(page);
	const point = (p: [number, number]) => [{ x: p[0], y: p[1], id: 1 }];
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from) });
	for (let i = 1; i <= 6; i++) {
		const x = from[0] + ((to[0] - from[0]) * i) / 6;
		const y = from[1] + ((to[1] - from[1]) * i) / 6;
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point([x, y]) });
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await cdp.detach();
}

async function noOverflow(page: Page) {
	const w = page.viewportSize()!.width;
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
}

async function openChannel(page: Page) {
	await page.goto('/channels/@me');
	await expect(tabs(page)).toBeVisible();
	await tab(page, 'Communities').click();
	await expect(page.getByRole('group', { name: 'Channels' })).toBeVisible();
	await page.getByRole('group', { name: 'Channels' }).getByRole('link').first().click();
	await expect(page.getByRole('log')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	await page.goto('/channels/@me');
	await expect(tabs(page)).toBeVisible();
});

test('the four tabs are there, big enough, inside the screen', async ({ page }, info) => {
	for (const name of ['Communities', 'Messages', 'Threads', 'Search']) {
		const box = await tab(page, name).boundingBox();
		expect(box!.height).toBeGreaterThanOrEqual(44);
		expect(box!.width).toBeGreaterThanOrEqual(44);
		expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
	}
	await noOverflow(page);
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-home.png` });
});

test('the start page is the list of conversations, over the whole screen', async ({ page }, info) => {
	const list = page.getByRole('main').getByRole('group', { name: 'Direct messages' });
	await expect(list).toBeVisible();
	expect((await list.boundingBox())!.width).toBeGreaterThan(page.viewportSize()!.width - 20);
	await expect(page.getByText('Pick a conversation from the list')).toBeHidden();
	await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
	await expect(tab(page, 'Messages')).toHaveAttribute('aria-current', 'page');
	await noOverflow(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-start.png` });
	// The tab and the back arrow of a conversation lead to it, without the drawer.
	await list.getByRole('link').first().click();
	await expect(page.getByRole('log')).toBeVisible();
	await page.getByRole('button', { name: 'Back', exact: true }).click();
	await expect(list).toBeVisible();
	await expect(page.locator('.nav')).toBeHidden();
	await openChannel(page);
	await tab(page, 'Messages').click();
	await expect(list).toBeVisible();
	await expect(page.locator('.nav')).toBeHidden();
	await expect(page.getByRole('log')).toHaveCount(0);
});

test('Servers shows the rail and the channel list, Messages the DM list', async ({ page }, info) => {
	await tab(page, 'Messages').click();
	await expect(page.getByRole('group', { name: 'Direct messages' })).toBeVisible();
	await expect(tab(page, 'Messages')).toHaveAttribute('aria-current', 'page');
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-messages.png` });
	await tab(page, 'Communities').click();
	await expect(rail(page)).toBeVisible();
	await expect(page.getByRole('group', { name: 'Channels' })).toBeVisible();
	await expect(tab(page, 'Communities')).toHaveAttribute('aria-current', 'page');
	await noOverflow(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-servers.png` });
});

test('Search opens the search screen', async ({ page }) => {
	await tab(page, 'Search').click();
	await expect(page.getByRole('region', { name: 'Search' })).toBeVisible();
	await expect(tab(page, 'Search')).toHaveAttribute('aria-current', 'page');
	await tab(page, 'Communities').click();
	await expect(page.getByRole('region', { name: 'Search' })).toBeHidden();
});

test('Threads opens the thread list of the channel', async ({ page }, info) => {
	await openChannel(page);
	await tab(page, 'Threads').click();
	await expect(page.getByRole('heading', { name: 'Threads' })).toBeVisible();
	await noOverflow(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-threads.png` });
});

test('the navigation drawer opens and closes by tap and by swipe', async ({ page }) => {
	const w = page.viewportSize()!.width;
	const drawer = page.locator('.nav');
	await expect(drawer).toBeHidden();
	await tab(page, 'Communities').click();
	await expect(drawer).toBeVisible();
	await page.getByRole('button', { name: 'Close navigation' }).click({ position: { x: w - 8, y: 300 } });
	await expect(drawer).toBeHidden();
	await swipe(page, [4, 400], [w * 0.7, 410]);
	await expect(drawer).toBeVisible();
	await swipe(page, [w * 0.6, 400], [20, 405]);
	await expect(drawer).toBeHidden();
	// Away from the edge, which is Android's Back.
	await openChannel(page);
	await swipe(page, [w * 0.35, 400], [w * 0.9, 410]);
	await expect(drawer).toBeVisible();
});

test('a finger held on a message opens its actions, also on a picture, and selects no text', async ({ page, context }, info) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await openChannel(page);
	const png = await page.evaluate(() => {
		const c = Object.assign(document.createElement('canvas'), { width: 300, height: 200 });
		c.getContext('2d')!.fillRect(0, 0, 300, 200);
		return c.toDataURL('image/png').split(',')[1];
	});
	await page.locator('input[type=file]').first().setInputFiles({ name: 'board.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
	const box = page.getByRole('textbox', { name: /^Message/ });
	await box.fill('Hold **these words** here');
	await box.press('Enter');
	const sheet = page.getByRole('dialog', { name: 'Message actions' });
	const cdp = await context.newCDPSession(page);
	const hold = async (what: Locator) => {
		await what.scrollIntoViewIfNeeded();
		const b = (await what.boundingBox())!;
		const at = (dx: number) => [{ x: b.x + b.width / 2 + dx, y: b.y + b.height / 2, id: 1 }];
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
		// A finger is never quite still.
		await page.waitForTimeout(150);
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(12) });
		await expect(sheet).toBeVisible({ timeout: 2000 });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await page.waitForTimeout(300);
		await expect(sheet).toBeVisible();
		expect(await page.evaluate(() => getSelection()!.toString())).toBe('');
	};
	const words = page.getByText('these words').last();
	expect(await words.evaluate((e) => getComputedStyle(e).userSelect)).toBe('none');
	await hold(page.getByRole('button', { name: 'View board.png' }));
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-hold.png` });
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('dialog', { name: 'board.png' })).toBeHidden();
	await hold(words);
	await sheet.getByRole('button', { name: 'Copy text' }).click();
	await expect(sheet).toBeHidden();
	await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Hold these words here');
});

test('an edit is saved or left with a button: a phone has no Escape key', async ({ page, context }, info) => {
	await openChannel(page);
	const box = page.getByRole('textbox', { name: /^Message/ });
	await box.fill('a typo heer');
	await box.press('Enter');
	const msg = page.locator('.msg', { hasText: 'a typo' }).last();
	const edit = page.getByRole('textbox', { name: 'Edit message' });
	const cdp = await context.newCDPSession(page);
	const sheet = page.getByRole('dialog', { name: 'Message actions' });
	const startEdit = async () => {
		// Again while the message is still on its way: it has no actions yet.
		await expect(async () => {
			const b = (await msg.locator('.text').boundingBox())!;
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + 20, y: b.y + b.height / 2, id: 1 }] });
			const open = await sheet.waitFor({ timeout: 1500 }).then(() => true, () => false);
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
			expect(open).toBe(true);
		}).toPass({ timeout: 10_000 });
		await page.waitForTimeout(300);
		await sheet.getByRole('button', { name: 'Edit message' }).tap();
		await expect(edit).toBeFocused();
	};
	await startEdit();
	await expect(page.getByText('Escape to cancel')).toBeHidden();
	const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
	expect((await cancel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-edit.png` });
	await edit.fill('a typo gone');
	await cancel.tap();
	await expect(edit).toHaveCount(0);
	await expect(msg).toContainText('a typo heer');
	// The keyboard does not come up again.
	await expect(box).not.toBeFocused();
	await startEdit();
	await edit.fill('a typo here');
	await page.getByRole('button', { name: 'Save', exact: true }).tap();
	await expect(edit).toHaveCount(0);
	await expect(msg).toContainText('a typo here');
});

test('the menu button of a channel lies in its row', async ({ page }, info) => {
	await openChannel(page);
	await tab(page, 'Communities').click();
	const row = page.locator('.nav .row').filter({ has: page.locator('.chan.active') }).first();
	const more = row.getByRole('button', { name: /^Menu of / });
	// Once the drawer has stopped sliding.
	await expect(async () => {
		const [link, button] = [(await row.locator('.chan').boundingBox())!, (await more.boundingBox())!];
		expect(button.x).toBeGreaterThan(link.x);
		expect(button.x + button.width).toBeLessThanOrEqual(link.x + link.width + 0.5);
		expect(button.y).toBeGreaterThanOrEqual(link.y - 0.5);
		expect(button.y + button.height).toBeLessThanOrEqual(link.y + link.height + 0.5);
	}).toPass({ timeout: 5000 });
	await more.click();
	await expect(page.getByRole('menu')).toBeVisible();
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-channel-menu.png` });
});

test('picking a community in the drawer keeps its channels in view', async ({ page }) => {
	const drawer = page.locator('.nav');
	await tab(page, 'Communities').click();
	// The first community is listed before any is picked: another one.
	const other = rail(page).locator('.slot button.item').nth(1);
	const name = (await other.getAttribute('title'))!;
	await expect(drawer.locator('.community-name')).not.toHaveText(name);
	await other.click();
	await expect(drawer.locator('.community-name')).toHaveText(name);
	await expect(page).toHaveURL(/\/channels\/(?!@me)[^/]+\/[^/]+/);
	await expect(drawer).toBeVisible();
	// The channel is what one goes to: then it closes.
	await drawer.locator('a[href*="/channels/"]:not([href*="@me"])').first().click();
	await expect(drawer).toBeHidden();
});

test('the member list is a drawer, by tap and by swipe', async ({ page }, info) => {
	await openChannel(page);
	const w = page.viewportSize()!.width;
	const members = page.getByRole('button', { name: 'Close Members' });
	await page.getByRole('button', { name: 'Toggle member list' }).click();
	await expect(members).toBeVisible();
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-members.png` });
	await members.click();
	await expect(members).toBeHidden();
	await swipe(page, [w - 4, 400], [w * 0.3, 405]);
	await expect(members).toBeVisible();
	await swipe(page, [w * 0.6, 400], [w - 10, 405]);
	await expect(members).toBeHidden();
	await page.waitForTimeout(300);
	await expect(page.locator('.nav'), 'one swipe does one thing').toBeHidden();
	await noOverflow(page);
});

test('touch targets in the chat header are at least 44 px', async ({ page }) => {
	await openChannel(page);
	for (const name of ['Back', 'Threads', 'Pinned messages', 'Toggle member list']) {
		const box = await page.getByRole('button', { name, exact: true }).first().boundingBox();
		expect(box!.width, name).toBeGreaterThanOrEqual(43.9);
		expect(box!.height, name).toBeGreaterThanOrEqual(43.9);
	}
});
