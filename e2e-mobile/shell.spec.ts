// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The phone shell on the mock backend: the menu at the top left, drawers by tap and by swipe, no overflow.
import { expect, type Locator, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';
import { closeMenu, drawer, menuButton, openCommunity, openMenu, rail, start } from './menu';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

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
	await start(page);
	await openCommunity(page);
	await page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: /general/ }).first().click();
	// The history is there: what is sent before it would be replaced by it.
	await expect(page.getByRole('log').locator('.msg').first()).toBeVisible();
}

async function openDm(page: Page) {
	await openMenu(page);
	await rail(page).getByRole('link', { name: /^Direct messages/ }).click();
	await page.getByRole('group', { name: 'Direct messages' }).getByRole('link').first().click();
	await expect(page.getByRole('log')).toBeVisible();
	await expect(drawer(page)).toBeHidden();
}

/** The menu button: at the top left, big enough to tap, and nothing lies over it. */
async function atTopLeft(page: Page) {
	await expect(drawer(page)).toBeHidden();
	const button = menuButton(page).last();
	await expect(button).toBeVisible();
	const box = (await button.boundingBox())!;
	expect(box.width).toBeGreaterThanOrEqual(43.9);
	expect(box.height).toBeGreaterThanOrEqual(43.9);
	expect(box.x).toBeLessThanOrEqual(16);
	expect(box.y).toBeLessThanOrEqual(16);
	await button.click({ trial: true });
}

test.beforeEach(async ({ page }) => {
	await start(page);
});

test('the start page is the menu on the conversations, and there is no bar at the bottom', async ({ page }, info) => {
	const list = drawer(page).getByRole('group', { name: 'Direct messages' });
	await expect(list).toBeVisible();
	await expect(rail(page)).toBeVisible();
	await expect(rail(page).getByRole('link', { name: /^Direct messages/ })).toHaveAttribute('aria-current', 'page');
	await expect(drawer(page).getByRole('button', { name: 'Write to somebody' })).toBeVisible();
	await expect(drawer(page).getByRole('link', { name: 'Settings' })).toBeVisible();
	await expect(page.getByRole('group', { name: 'Direct messages' })).toHaveCount(1);
	await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
	expect(await page.locator('.shell').evaluate((e) => e.getBoundingClientRect().height)).toBe(page.viewportSize()!.height);
	await noOverflow(page);
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-start.png` });
	await closeMenu(page);
	await atTopLeft(page);
	await list.page().getByRole('button', { name: 'Open navigation' }).click();
	await list.getByRole('link').first().click();
	await expect(page.getByRole('log')).toBeVisible();
	await expect(drawer(page)).toBeHidden();
});

test('the menu shows a community or the conversations beside the rail, and stays open', async ({ page }, info) => {
	await openCommunity(page);
	await expect(drawer(page)).toBeVisible();
	await expect(rail(page).getByRole('link', { name: /^Direct messages/ })).not.toHaveAttribute('aria-current', 'page');
	await expect(page).toHaveURL(/\/channels\/(?!@me)[^/]+\/[^/]+/);
	const url = page.url();
	await noOverflow(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-servers.png` });
	// The DM button: the list takes the channels' place, and the page stays.
	await rail(page).getByRole('link', { name: /^Direct messages/ }).click();
	await expect(drawer(page).getByRole('group', { name: 'Direct messages' })).toBeVisible();
	await expect(page.getByRole('group', { name: 'Channels' })).toHaveCount(0);
	await expect(rail(page)).toBeVisible();
	await expect(drawer(page)).toBeVisible();
	expect(page.url()).toBe(url);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-messages.png` });
});

test('a channel and a DM have the menu button, which opens what they belong to', async ({ page }, info) => {
	await openChannel(page);
	await atTopLeft(page);
	await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-channel.png` });
	await openMenu(page);
	await expect(page.getByRole('group', { name: 'Channels' })).toBeVisible();
	await closeMenu(page);
	await openDm(page);
	await atTopLeft(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-dm.png` });
	await openMenu(page);
	await expect(drawer(page).getByRole('group', { name: 'Direct messages' })).toBeVisible();
});

test('the search of the menu and of the chat header is the phone search, with the menu button', async ({ page }, info) => {
	await expect(drawer(page).getByText('Ctrl K')).toBeHidden();
	await expect(drawer(page).getByRole('button', { name: /^(Back|Forward)$/ })).toHaveCount(0);
	await drawer(page).getByRole('button', { name: 'Search', exact: true }).click();
	const view = page.getByRole('region', { name: 'Search' });
	await expect(view).toBeVisible();
	await expect(page.getByRole('dialog', { name: 'Search' })).toHaveCount(0);
	await atTopLeft(page);
	await noOverflow(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-search.png` });
	await view.getByRole('button', { name: 'Close search' }).click();
	await expect(view).toBeHidden();
	await openChannel(page);
	await page.locator('.chat .main > header').getByRole('button', { name: 'Search', exact: true }).click();
	await expect(view).toBeVisible();
	// Back to the channel by the menu, also to the one that is open.
	await openMenu(page);
	await page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: /general/ }).first().click();
	await expect(view).toBeHidden();
});

test('the Threads row of a community opens its thread list', async ({ page }, info) => {
	await expect(drawer(page).getByRole('button', { name: 'Threads', exact: true })).toHaveCount(0);
	await openCommunity(page);
	await drawer(page).getByRole('button', { name: 'Threads', exact: true }).click();
	const view = page.getByRole('region', { name: 'Threads' });
	await expect(view).toBeVisible();
	await atTopLeft(page);
	await noOverflow(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-threads.png` });
	await view.getByRole('button', { name: 'Close threads' }).click();
	await expect(view).toBeHidden();
});

test('a new account has its ways in front of it, and the menu closed', async ({ page }, info) => {
	await page.evaluate(() => {
		const app = (window as unknown as { __app: { dms: unknown[]; communities: unknown[] } }).__app;
		app.communities = [];
		app.dms = [];
	});
	await expect(page.locator('.ways').getByRole('button', { name: 'Write to somebody' })).toBeVisible();
	await expect(drawer(page)).toBeHidden();
	await atTopLeft(page);
	await noOverflow(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-empty.png` });
});

test('the menu button has a dot when something waits elsewhere', async ({ page }, info) => {
	await openChannel(page);
	type Mock = {
		activeId: string;
		readStates: Record<string, { unread: number; mentions: number }>;
		dmRequests: unknown[];
		listedDms: { id: string }[];
		structure: Record<string, { channels: { id: string }[] }>;
		prefs: { chooseNotification(scope: string, id: string, choice: unknown): Promise<void> };
	};
	/** Only this waits: in the open channel, another one or a conversation. */
	const wait = (where: 'open' | 'channel' | 'dm' | 'nowhere', unread: number, mentions = 0) =>
		page.evaluate(
			([where, unread, mentions]) => {
				const app = (window as unknown as { __app: Mock }).__app;
				const other = Object.values(app.structure).flatMap((c) => c.channels).find((c) => c.id !== app.activeId)!;
				const id = { open: app.activeId, channel: other.id, dm: app.listedDms[0].id, nowhere: '' }[where as 'open'];
				app.dmRequests = [];
				app.readStates = id ? { [id]: { unread: unread as number, mentions: mentions as number } } : {};
			},
			[where, unread, mentions] as const
		);
	const button = menuButton(page);
	const dot = button.locator('.waiting');
	const none = async () => {
		await expect(dot).toHaveCount(0);
		await expect(button).toHaveAccessibleName('Open navigation');
	};
	const some = async () => {
		await expect(dot).toBeVisible();
		await expect(button).toHaveAccessibleName('Open navigation, new messages');
	};
	await wait('nowhere', 0);
	await none();
	await wait('channel', 3);
	await none();
	await wait('open', 1, 1);
	await none();
	await wait('channel', 1, 1);
	await some();
	await wait('dm', 1);
	await some();
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-channel-dot.png` });
	// Muted as the rail counts it.
	await page.evaluate(async () => {
		const app = (window as unknown as { __app: Mock }).__app;
		await app.prefs.chooseNotification('channel', app.listedDms[0].id, { mute: 'forever' });
	});
	await none();
	await page.evaluate(() => {
		(window as unknown as { __app: Mock }).__app.dmRequests = [{ conversationId: 'x', ignored: false }];
	});
	await some();
	await openMenu(page);
	await expect(page.locator('.menu-button .waiting')).toHaveCount(0);
});

test('the menu button is there on a call, a missing page and a community without channels', async ({ page }) => {
	const opens = async () => {
		await atTopLeft(page);
		await openMenu(page);
		await closeMenu(page);
	};
	await page.goto('/channels/@me/dm-ada?call=1');
	await expect(page.getByTestId('voice-stage')).toBeVisible();
	await opens();
	await page.goto('/channels/@me/nothing-here');
	await expect(page.getByText('This conversation does not exist.')).toBeVisible();
	await opens();
	// A community whose channels are taken away: first the open one does not exist, then none is left.
	await openChannel(page);
	await page.evaluate(() => {
		const app = (window as unknown as { __app: { structure: Record<string, { channels: unknown[] }> } }).__app;
		for (const c of Object.values(app.structure)) c.channels = [];
	});
	await expect(page.getByText('This channel does not exist.')).toBeVisible();
	await opens();
	await openMenu(page);
	await rail(page).locator('.slot button[title]').first().click();
	await expect(page.getByText('This community has no channels yet.')).toBeVisible();
	await closeMenu(page);
	await opens();
});

test('the navigation drawer opens and closes by tap and by swipe', async ({ page }) => {
	const w = page.viewportSize()!.width;
	const drawer = page.locator('.nav');
	await expect(drawer).toBeVisible();
	await closeMenu(page);
	await openMenu(page);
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
	await page.locator('.msg').filter({ has: edit }).getByRole('button', { name: 'Save', exact: true }).tap();
	await expect(edit).toHaveCount(0);
	await expect(msg).toContainText('a typo here');
});

test('the menu button of a channel lies in its row', async ({ page }, info) => {
	await openChannel(page);
	await openMenu(page);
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
	await openMenu(page);
	await expect(drawer.locator('.community-name')).toHaveCount(0);
	const other = rail(page).locator('.slot button.item').nth(1);
	const name = (await other.getAttribute('title'))!;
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
	// The menu button's name also says whether something waits.
	for (const name of [/^Open navigation/, 'Threads', 'Pinned messages', 'Toggle member list']) {
		// In the header: the drawer, still sliding away, has a Threads button too.
		const box = await page.locator('.chat .main > header').getByRole('button', { name, exact: true }).boundingBox();
		expect(box!.width, String(name)).toBeGreaterThanOrEqual(43.9);
		expect(box!.height, String(name)).toBeGreaterThanOrEqual(43.9);
	}
});
