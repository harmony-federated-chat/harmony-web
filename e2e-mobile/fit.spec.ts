// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What must fit on a phone: the end of the conversation above a field that grows with its text,
// and the buttons of a message in one row.
import { expect, test } from '@playwright/test';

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
