// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Sizes and places on a wide window, and at 1024 and 390 px, measured in the browser: the settings
// pages, the community's name and the small faults of looks. On the mock backend. Every step also
// takes a picture in both themes (SHOTS_DIR). Voice needs a server: e2e/voice.spec.ts has that.
import { expect, type Locator, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';
const WIDTHS = [1280, 1024, 390];

test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'iphone', 'a wide window, once'));

/** A picture at every width and in both themes, then back to the wide window. */
async function shots(page: Page, name: string, check?: (width: number) => Promise<void>) {
	mkdirSync(SHOTS, { recursive: true });
	for (const width of WIDTHS) {
		await page.setViewportSize({ width, height: 800 });
		await check?.(width);
		for (const theme of ['dark', 'light']) {
			await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
			await page.screenshot({ path: `${SHOTS}/${name}-${width}-${theme}.png` });
		}
	}
	await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
	await page.setViewportSize({ width: 1280, height: 800 });
}

/** How far `inner` sticks out of `outer` to the right, in px. */
async function sticksOut(inner: Locator, outer: Locator) {
	let out = 0;
	// A box is null while the element is drawn again, as after a change of width.
	await expect(async () => {
		const [i, o] = [await inner.boundingBox(), await outer.boundingBox()];
		expect(i && o).toBeTruthy();
		out = i!.x + i!.width - (o!.x + o!.width);
	}).toPass();
	return out;
}

async function openChannel(page: Page) {
	await page.goto('/channels/@me');
	await page.getByRole('navigation', { name: 'Communities' }).locator('.slot button[title]').first().click();
	await page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: /general/ }).first().click();
	// The history is there: what is sent before it would be replaced by it.
	await expect(page.getByRole('log').locator('.msg').first()).toBeVisible();
}

/** From the menu under the community's name, else (as it was before) from the icon beside it. */
async function fromCommunity(page: Page, item: string, icon = item) {
	const name = page.locator('.community-name');
	if (await name.count()) {
		await name.click();
		await page.getByRole('menuitem', { name: item, exact: true }).click();
	} else await page.getByRole('button', { name: icon, exact: true }).first().click();
}

async function newChannel(page: Page, kind: string, name: string) {
	await fromCommunity(page, 'Create a channel');
	const dialog = page.getByRole('dialog', { name: 'New channel' });
	await dialog.getByRole('button', { name: kind, exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(dialog).toBeHidden();
}

test('the name of the community has the room', async ({ page }) => {
	await openChannel(page);
	const header = page.locator('.sidebar > header');
	await expect(header.getByRole('button', { name: 'Invite people' })).toBeVisible();
	const [all, name] = await header.evaluate((h) => [h.clientWidth, h.querySelector('h2')!.clientWidth]);
	expect.soft(name / all, 'share of the header that is the name').toBeGreaterThan(0.7);
	await header.locator('.community-name').click();
	const menu = page.getByRole('menu', { name: /^Community / });
	await expect(menu.getByRole('menuitem').first()).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(menu.getByRole('menuitem').nth(1)).toBeFocused();
	await shots(page, 'community-menu', async (w) => {
		if (w !== 390) expect.soft(await sticksOut(menu, page.locator('.sidebar'))).toBeLessThanOrEqual(0);
	});
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(header.locator('.community-name')).toBeFocused();
	// Also when the focus had left the menu, as a change of width can do.
	await header.locator('.community-name').click();
	await expect(menu.getByRole('menuitem').first()).toBeFocused();
	await page.evaluate(() => (document.activeElement as HTMLElement).blur());
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await expect(header.locator('.community-name')).toBeFocused();
});

test('community settings, the windows and the lists look right', async ({ page }) => {
	await openChannel(page);

	await fromCommunity(page, 'Community settings');
	const settings = page.getByRole('dialog', { name: 'Community settings' });
	await shots(page, 'u32-settings-save', async () => {
		const gap = await settings.evaluate((d) => {
			const save = [...d.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save')!;
			return d.querySelector('label[for="cs-icon"]')!.getBoundingClientRect().top - save.getBoundingClientRect().bottom;
		});
		expect.soft(gap, 'between Save and Icon').toBeGreaterThanOrEqual(8);
	});
	await page.keyboard.press('Escape');

	// The roles are a tab of the settings now; before, of the screen behind the triangle.
	if (await page.locator('.community-name').count()) await fromCommunity(page, 'Community settings');
	else await page.getByRole('button', { name: 'Moderate', exact: true }).click();
	const screen = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Roles', exact: true }) });
	await screen.getByRole('button', { name: 'Roles', exact: true }).click();
	await screen.getByRole('button', { name: /Admin/ }).first().click();
	const powerful = screen.locator('small.danger').first();
	await powerful.scrollIntoViewIfNeeded();
	await shots(page, 'u32-powerful', async () => {
		const gap = await powerful.evaluate((small) => {
			const range = document.createRange();
			range.selectNodeContents(small.parentElement!.firstChild!);
			const word = range.getClientRects();
			range.selectNodeContents(small);
			return range.getClientRects()[0].left - word[word.length - 1].right;
		});
		expect.soft(gap, 'between the permission and "Powerful"').toBeGreaterThanOrEqual(3);
	});
	await page.keyboard.press('Escape');

	await fromCommunity(page, 'Create a channel');
	const fresh = page.getByRole('dialog', { name: 'New channel' });
	await shots(page, 'u32-new-channel', async () => {
		expect.soft(await sticksOut(fresh.getByRole('button', { name: 'Voice', exact: true }), fresh)).toBeLessThanOrEqual(-8);
	});
	await page.keyboard.press('Escape');

	await page.getByRole('button', { name: 'Emoji and stickers' }).first().click();
	const picker = page.getByRole('dialog', { name: /picker$/ });
	await shots(page, 'u32-emoji', async () => {
		const [over, out] = await picker.evaluate((p) => {
			const grid = p.querySelector('.grid')!;
			const right = Math.max(...[...grid.children].map((c) => c.getBoundingClientRect().right));
			let box: Element = grid;
			while (box !== p && getComputedStyle(box).overflowY === 'visible') box = box.parentElement!;
			return [box.scrollWidth - box.clientWidth, right - (box.getBoundingClientRect().left + box.clientWidth)];
		});
		expect.soft(over, 'the emoji scroll sideways').toBeLessThanOrEqual(0);
		expect.soft(out, 'the last column is cut').toBeLessThanOrEqual(0.5);
	});
	await page.keyboard.press('Escape');
});

test('pinned messages, a long quote and a forum look right', async ({ page }) => {
	await openChannel(page);
	const log = page.getByRole('log');
	const box = page.getByRole('textbox', { name: /Message #/ });
	const long = 'A long message that goes on and on, far past the width of a narrow column. '.repeat(3);
	await box.fill(long);
	await box.press('Enter');
	const sent = log.locator('.msg', { hasText: 'A long message' }).last();
	await expect(sent).toBeVisible();
	await sent.locator('button[aria-label="Reply"]').dispatchEvent('click');
	await box.fill('Agreed.');
	await box.press('Enter');
	const quote = log.locator('.reply-ref').last();
	await expect(quote).toBeVisible();
	await shots(page, 'u32-quote', async (w) => {
		// Made narrow, the channel list is out over the chat: choosing the channel puts it away.
		const link = page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: /general/ }).first();
		if (w === 390 && ((await link.boundingBox())?.x ?? -1) >= 0) await link.click({ timeout: 3000 }).catch(() => {});
		await expect(quote).toBeVisible();
		expect.soft(await sticksOut(quote, log)).toBeLessThanOrEqual(0);
	});

	await sent.locator('button[aria-label="Pin message"]').dispatchEvent('click');
	await page.getByRole('button', { name: 'Pinned messages' }).first().click();
	const unpin = page.getByRole('button', { name: 'Unpin', exact: true });
	await expect(unpin).toBeVisible();
	await shots(page, 'u32-unpin', async (w) => {
		// A browser's own grey button has a background and a border.
		if (w === 1280) expect.soft(await unpin.evaluate((b) => getComputedStyle(b).borderTopWidth)).toBe('0px');
	});
	await page.getByRole('button', { name: 'Pinned messages' }).first().click();

	await newChannel(page, 'Forum', 'ideas');
	await page.getByRole('button', { name: 'New post' }).first().click();
	const post = page.getByRole('dialog');
	await post.getByRole('textbox').first().fill('Only one');
	await post.getByRole('textbox').nth(1).fill('The only post');
	await post.getByRole('button', { name: /^(Post|Create)/ }).click();
	await expect(page.locator('.count')).toContainText('1 post');
	await shots(page, 'u32-counted', async () => {
		await expect.soft(page.locator('.count')).toHaveText('1 post');
	});
});

test('own settings: a page for personas, key backup under Security, the name by the picture', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await openChannel(page);
	const channel = new URL(page.url()).pathname;
	await page.getByRole('link', { name: 'Settings', exact: true }).click();
	const menu = page.getByRole('navigation', { name: 'Settings sections' });
	await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();
	const name = page.getByLabel('Display name');
	const picture = page.locator('main .account [role="img"]').first();
	await shots(page, 'u30-account', async (w) => {
		if (w === 390) return;
		const [n, p] = [await name.boundingBox(), await picture.boundingBox()];
		expect.soft(n!.x, 'the name is beside the picture').toBeGreaterThan(p!.x + p!.width);
		expect.soft(n!.y, 'and level with it').toBeLessThan(p!.y + p!.height + 8);
	});

	await menu.getByRole('button', { name: 'Personas', exact: true }).click();
	await expect.soft(page.getByRole('heading', { level: 1, name: 'Personas' })).toBeVisible();
	await shots(page, 'u30-personas');
	await menu.getByRole('button', { name: 'Security', exact: true }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
	await expect(page.getByRole('heading', { level: 2, name: 'Key backup' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Personas' })).toHaveCount(0);
	await shots(page, 'u30-security');

	await page.getByRole('button', { name: /recovery code$/ }).click();
	const code = page.getByRole('dialog', { name: 'Your recovery code' });
	await code.getByRole('button', { name: 'Copy', exact: true }).click();
	await expect(code.getByRole('status')).toHaveText('Copied');
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await code.getByTestId('recovery-code').textContent());
	await shots(page, 'u30-code');
	await code.getByRole('button', { name: 'I saved it' }).click();

	await page.getByRole('link', { name: 'Back to chat' }).click();
	await expect(page).toHaveURL(channel);
});

test('own settings: addresses lead to their page, and back leads to the messages', async ({ page }) => {
	for (const [hash, heading] of [['#personas', 'Personas'], ['#security', 'Security'], ['#nothing', 'My account']]) {
		await page.goto('/channels/@me');
		await page.goto(`/settings${hash}`);
		await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
	}
	await page.getByRole('link', { name: 'Back to chat' }).click();
	await expect(page).toHaveURL(/\/channels\/@me/);
});

test('who has read a message stands under its text, at the left', async ({ page }) => {
	await openChannel(page);
	const readers = page.getByRole('button', { name: /^Read by/ });
	const text = page.getByRole('log').locator('.msg .content').last();
	// Again until it holds: the channel is still loading, and draws its messages anew.
	await expect(async () => {
		await page.evaluate(() => {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			const app = (window as any).__app;
			const last = app.conversation(app.activeId).messages.at(-1);
			const user = Object.keys(app.users).find((u) => u !== app.meId && u !== last.authorId);
			const list = [{ user, upTo: last.id, at: null }];
			app.backend.loadReadReceipts = async () => list;
			app.prefs.receipts.set(app.activeId, list);
		});
		await expect(readers.locator('svg').first()).toBeVisible({ timeout: 1000 });
		const [r, t] = [await readers.boundingBox({ timeout: 1000 }), await text.boundingBox({ timeout: 1000 })];
		expect(Math.abs(r!.x - t!.x), 'px between the left edges').toBeLessThanOrEqual(2);
	}).toPass({ timeout: 15_000 });
	await page.screenshot({ path: `${SHOTS}/readers.png` });
});

test('an emoji picker is not cut off by a narrow conversation', async ({ page }) => {
	await openChannel(page);
	await page.setViewportSize({ width: 800, height: 700 });
	const picker = page.getByRole('dialog', { name: /picker$/ });
	const whole = async () => {
		await expect(picker).toBeVisible();
		// All four corners are the picker's own: nothing lies over them or cuts them off.
		const hits = await picker.evaluate((p) => {
			const b = p.getBoundingClientRect();
			const at = (x: number, y: number) => p.contains(document.elementFromPoint(x, y));
			return [at(b.left + 12, b.top + 12), at(b.right - 12, b.top + 12), at(b.left + 12, b.bottom - 12), at(b.right - 12, b.bottom - 12)];
		});
		expect(hits).toEqual([true, true, true, true]);
	};
	await page.getByRole('button', { name: 'Emoji and stickers' }).first().click();
	await whole();
	await page.screenshot({ path: `${SHOTS}/picker-narrow.png` });
	await page.keyboard.press('Escape');
	const msg = page.getByRole('log').locator('.msg').last();
	await msg.hover();
	await msg.getByRole('button', { name: 'Add reaction' }).click();
	await whole();
	await page.screenshot({ path: `${SHOTS}/picker-reaction.png` });
	await picker.getByRole('button', { name: 'grinning', exact: true }).first().click();
	await expect(picker).toBeHidden();
});

test('the community settings fit a phone, and a role opens on its own there', async ({ page }) => {
	await openChannel(page);
	await fromCommunity(page, 'Community settings');
	await page.setViewportSize({ width: 390, height: 800 });
	const settings = page.getByRole('dialog', { name: 'Community settings' });
	const tabs = settings.getByRole('navigation').getByRole('button');
	for (let i = 0; i < (await tabs.count()); i++) {
		const label = (await tabs.nth(i).textContent())!.trim();
		await tabs.nth(i).click();
		await expect(settings.getByText(/^Loading/)).toHaveCount(0);
		const over = await settings.locator('section').first().evaluate((s) => s.scrollWidth - s.clientWidth);
		expect.soft(over, `"${label}" is wider than its place`).toBeLessThanOrEqual(0);
		await page.screenshot({ path: `${SHOTS}/settings-phone-${i}.png` });
	}
	await settings.getByRole('button', { name: 'Roles', exact: true }).click();
	const list = settings.getByRole('list', { name: 'Roles' });
	const name = settings.getByRole('textbox', { name: 'Name', exact: true });
	await expect(list).toBeVisible();
	await expect(name).toBeHidden();
	await settings.getByRole('button', { name: /Moderator/ }).first().click();
	await expect(name).toHaveValue('Moderator');
	await expect(list).toBeHidden();
	const over = await settings.locator('section').first().evaluate((s) => s.scrollWidth - s.clientWidth);
	expect(over, 'the role is wider than its place').toBeLessThanOrEqual(0);
	await page.screenshot({ path: `${SHOTS}/settings-phone-role.png` });
	await settings.getByRole('button', { name: 'All roles' }).click();
	await expect(list).toBeVisible();
	// On a wide window both stand side by side, without the way back.
	await page.setViewportSize({ width: 1280, height: 800 });
	await expect(list).toBeVisible();
	await expect(name).toBeVisible();
	await expect(settings.getByRole('button', { name: 'All roles' })).toBeHidden();
});

test("names in the chat have their role's colour, readable in both themes", async ({ page }) => {
	await openChannel(page);
	const log = page.getByRole('log');
	const colours = () => log.locator('.author').evaluateAll((all) => [...new Set(all.map((a) => getComputedStyle(a).color))]);
	const text = () => log.evaluate((l) => getComputedStyle(l).color);
	await expect.poll(async () => (await colours()).length).toBeGreaterThan(1);
	const dark = await colours();
	const plain = await text();
	expect(dark.some((c) => c !== plain)).toBe(true);
	await page.screenshot({ path: `${SHOTS}/name-colours-dark.png` });
	await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
	await page.screenshot({ path: `${SHOTS}/name-colours-light.png` });
	expect(await colours()).not.toEqual(dark);
});

// With a mouse: on a phone the menu of a message copies its text (shell.spec.ts).
test('copying messages takes their text, not the buttons beside them', async ({ page }) => {
	await openChannel(page);
	const select = () =>
		page.evaluate(() => {
			const log = document.querySelector('[role="log"]')!;
			getSelection()!.selectAllChildren(log);
			return { text: getSelection()!.toString(), first: log.querySelector<HTMLElement>('.msg .text')!.innerText.trim().split('\n')[0] };
		});
	// Older messages may still come in above while it is read.
	await expect(async () => {
		const { text, first } = await select();
		expect(text).toContain(first);
	}).toPass();
	const { text } = await select();
	const buttons = await page.getByRole('log').locator('.msg .toolbar .emoji').evaluateAll((els) => [...new Set(els.map((e) => e.textContent!.trim()))].filter(Boolean));
	expect(buttons.length).toBeGreaterThan(0);
	const lines = text.split('\n').map((l) => l.trim());
	expect(buttons.filter((b) => lines.includes(b))).toEqual([]);
});
