// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What must fit on a phone: the end of the conversation above a field that grows with its text,
// and the buttons of a message in one row.
import { expect, test, type Page } from '@playwright/test';

test('the newest message stays above a field that grows', async ({ page }) => {
	await page.goto('/channels/@me/dm-ada');
	const field = page.locator('textarea[data-composer]').first();
	await expect(field).toBeVisible();
	const list = page.getByRole('log').first();
	const below = () => list.evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight));
	await expect.poll(below).toBeLessThan(2);
	const low = (await field.boundingBox())!.height;
	await field.focus();
	for (let i = 0; i < 9; i++) {
		await page.keyboard.insertText(`line ${i} with some words to fill the width of a phone `);
		// The list hears of its scroll in the next frames.
		await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
		expect(await below(), `after line ${i}`).toBeLessThan(2);
	}
	expect((await field.boundingBox())!.height).toBeGreaterThan(low + 100);
	// And back again.
	await field.fill('');
	await expect.poll(async () => (await field.boundingBox())!.height).toBeLessThan(low + 2);
	expect(await below()).toBeLessThan(2);
});

test('the buttons of a message stand in one row', async ({ page }) => {
	await page.goto('/channels/@me/dm-ada');
	const bars = page.locator('.toolbar');
	await expect(bars.first()).toBeAttached();
	// Every message has its own set: somebody else's can be reported, one's own changed.
	const rows = await bars.evaluateAll((all) => all.map((b) => ({ n: b.querySelectorAll('.icon-btn').length, tops: new Set([...b.querySelectorAll('.icon-btn')].map((x) => Math.round(x.getBoundingClientRect().top))).size, cut: [...b.querySelectorAll('.icon-btn')].some((x) => x.getBoundingClientRect().left < 0 || x.getBoundingClientRect().width < 32) })));
	expect(Math.max(...rows.map((r) => r.n))).toBeGreaterThan(7);
	for (const r of rows) expect(r).toEqual({ n: r.n, tops: 1, cut: false });
});

/** Two fingers moving apart; how far the page is zoomed then. */
async function pinch(page: Page): Promise<number> {
	const cdp = await page.context().newCDPSession(page);
	const fingers = (apart: number) => [{ x: 180 - apart, y: 350, id: 0 }, { x: 180 + apart, y: 350, id: 1 }];
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(30) });
	for (let apart = 40; apart <= 130; apart += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(apart) });
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	return page.evaluate(() => visualViewport!.scale);
}

test('two fingers zoom a page in the browser', async ({ page }) => {
	await page.goto('/channels/@me/dm-ada');
	await expect(page.getByRole('log').first()).toBeVisible();
	expect(await pinch(page)).toBeGreaterThan(1.2);
});

test('two fingers do not zoom the installed app, one still scrolls', async ({ page }) => {
	await page.goto('/channels/@me/dm-ada');
	const list = page.getByRole('log').first();
	await expect(list).toBeVisible();
	// The browser cannot be made to say that the app is installed: the rules for it are turned on.
	const on = await page.evaluate(() => {
		const rules = [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r): r is CSSMediaRule => r instanceof CSSMediaRule && r.media.mediaText.includes('display-mode: standalone'));
		for (const r of rules) r.media.mediaText = 'all';
		return rules.length;
	});
	expect(on).toBeGreaterThan(0);
	expect(await pinch(page)).toBe(1);
	const top = () => list.evaluate((el) => el.scrollTop);
	const before = await top();
	const cdp = await page.context().newCDPSession(page);
	const finger = (y: number) => [{ x: 180, y, id: 0 }];
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: finger(300) });
	for (let y = 320; y <= 500; y += 20) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: finger(y) });
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await expect.poll(top).toBeLessThan(before);
});
