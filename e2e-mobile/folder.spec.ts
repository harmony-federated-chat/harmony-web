// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A folder in the rail of the drawer, on the mock backend: its face, the second column, no
// overflow.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const rail = (page: Page) => page.getByRole('navigation', { name: 'Communities' });

/** A finger swipe to the left with real touch events (Chromium DevTools protocol). */
async function swipeLeft(page: Page, from: number, to: number) {
	const cdp = await page.context().newCDPSession(page);
	const point = (x: number) => [{ x, y: 400, id: 1 }];
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from) });
	for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(from + ((to - from) * i) / 6) });
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await cdp.detach();
}

/** Makes a folder of the first two communities; returns their names. */
async function makeFolder(page: Page) {
	await page.goto('/channels/@me');
	await tabs(page).getByRole('button', { name: 'Communities', exact: true }).click();
	const icons = rail(page).locator('.slot button.item');
	const names = [(await icons.nth(0).getAttribute('title'))!, (await icons.nth(1).getAttribute('title'))!];
	await rail(page).getByTitle(names[0], { exact: true }).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'New folder' }).click();
	await rail(page).getByTitle(names[1], { exact: true }).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Add to Folder 1' }).click();
	return names;
}

const folder = (page: Page) => rail(page).getByRole('button', { name: /^Folder/ });
const members = (page: Page) => rail(page).getByRole('group', { name: 'In Folder 1' });

async function noOverflow(page: Page) {
	const w = page.viewportSize()!.width;
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
	for (const part of ['.nav', '.nav .side']) {
		const box = (await page.locator(part).boundingBox())!;
		expect(box.x + box.width).toBeLessThanOrEqual(w + 0.5);
	}
}

test('an open folder is a second column, and the drawer is wider', async ({ page }, info) => {
	mkdirSync(SHOTS, { recursive: true });
	const names = await makeFolder(page);
	await expect(folder(page)).toHaveAttribute('aria-expanded', 'false');
	await expect(folder(page).locator('.face .mini')).toHaveCount(2);
	const closed = (await page.locator('.nav').boundingBox())!;
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-folder-closed.png` });

	await folder(page).click();
	await expect(folder(page)).toHaveAttribute('aria-expanded', 'true');
	for (const name of names) await expect(members(page).getByTitle(name, { exact: true })).toBeVisible();
	const column = rail(page).locator('.folder-column');
	await expect(column.getByTitle('Folder 1', { exact: true })).toBeVisible();
	await expect(async () => {
		const [strip, col, side, nav] = await Promise.all(
			['.strip', '.folder-column', '.side', '.nav'].map(async (s) => (await page.locator(`.nav${s === '.nav' ? '' : ' ' + s}`).boundingBox())!)
		);
		expect(col.x).toBeCloseTo(strip.x + strip.width, 0);
		expect(side.x).toBeCloseTo(col.x + col.width, 0);
		expect(side.width).toBeGreaterThanOrEqual(200);
		expect(nav.width).toBeGreaterThan(closed.width);
	}).toPass({ timeout: 5000 });
	await noOverflow(page);
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-folder-open.png` });

	await folder(page).click();
	await expect(column).toHaveCount(0);
	await folder(page).click();
	const w = page.viewportSize()!.width;
	await swipeLeft(page, w * 0.8, 20);
	await expect(page.locator('.nav')).toBeHidden();
});

test('a community is dragged out of the column and back into it, and the wide layout', async ({ page }, info) => {
	test.skip(info.project.name !== 'narrow360', 'the same on every screen; run once');
	mkdirSync(SHOTS, { recursive: true });
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto('/channels/@me');
	const icons = rail(page).locator('.slot button.item');
	const names = [(await icons.nth(0).getAttribute('title'))!, (await icons.nth(1).getAttribute('title'))!];
	await rail(page).getByTitle(names[0], { exact: true }).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'New folder' }).click();
	await rail(page).getByTitle(names[1], { exact: true }).click({ button: 'right' });
	await page.getByRole('menuitem', { name: 'Add to Folder 1' }).click();
	await page.screenshot({ path: `${SHOTS}/wide-folder-closed.png` });
	await folder(page).click();
	await page.screenshot({ path: `${SHOTS}/wide-folder-open.png` });

	const second = () => members(page).getByTitle(names[1], { exact: true });
	// Below the last icon of the rail: out of the folder, last.
	await second().dragTo(rail(page).locator('.strip .end'));
	await expect(second()).toHaveCount(0);
	const loose = () => rail(page).locator('.strip').getByTitle(names[1], { exact: true });
	await expect(loose()).toBeVisible();
	// The empty space of the column is the end of the folder.
	const col = (await rail(page).locator('.folder-column').boundingBox())!;
	await loose().dragTo(rail(page).locator('.folder-column'), { targetPosition: { x: 36, y: col.height - 20 } });
	await expect(second()).toBeVisible();
	await expect(members(page).locator('button.item').last()).toHaveAttribute('title', names[1]);
	// The head of the column is the start of the folder.
	await second().dragTo(rail(page).locator('.folder-column .head'));
	await expect(members(page).locator('button.item').first()).toHaveAttribute('title', names[1]);
});
