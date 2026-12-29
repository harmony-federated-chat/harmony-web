// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Blocking servers in the administration and a community's own choice of servers, on the mock
// backend: on the phones, and once on a wide window. Pictures go to SHOTS_DIR.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('mock-admin', '1'));
});

async function shot(page: Page, project: string, name: string) {
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${project}-${name}.png` });
}

async function noOverflow(page: Page) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

async function blockAndUnblock(page: Page, project: string) {
	await page.goto('/settings');
	await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Administration' }).click();
	await page.getByRole('tab', { name: 'Servers' }).click();
	const list = page.getByRole('list', { name: 'Servers' });
	const row = list.getByRole('button', { name: /^chat\.example\.net/ });
	await expect(row).toContainText('2 people, 2 members here');
	await shot(page, project, 'admin-servers');
	await noOverflow(page);

	await row.click();
	await page.getByRole('button', { name: 'Block server' }).click();
	const dialog = page.getByRole('dialog', { name: 'Block a server' });
	await expect(dialog.getByRole('checkbox', { name: 'Also everything under it' })).toBeChecked();
	await dialog.getByRole('textbox', { name: 'Note (optional)' }).fill('spam');
	await shot(page, project, 'admin-block');
	await dialog.getByRole('button', { name: 'Block server' }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByTestId('server-detail')).toContainText('Blocked');
	await shot(page, project, 'admin-detail');
	await noOverflow(page);
	await page.getByRole('button', { name: 'Unblock', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Block server' })).toBeVisible();

	// What the configuration blocks stays, and a block of a parent is lifted there.
	await page.getByRole('button', { name: 'All servers' }).click();
	await list.getByRole('button', { name: /^bad\.example/ }).click();
	await expect(page.getByText("Set in the server's configuration")).toBeVisible();
	await expect(page.getByRole('button', { name: /^Unblock/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'All servers' }).click();
	await list.getByRole('button', { name: /^cdn\.spam\.example/ }).click();
	await expect(page.getByText('Blocked with spam.example')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Unblock spam.example' })).toBeVisible();
	await page.getByRole('button', { name: 'All servers' }).click();

	// One that is not in the list.
	await page.getByRole('button', { name: 'Block another server' }).click();
	await dialog.getByRole('textbox', { name: 'Domain' }).fill('not a domain');
	await dialog.getByRole('button', { name: 'Block server' }).click();
	await expect(dialog.getByRole('alert')).toContainText('domain');
	await dialog.getByRole('textbox', { name: 'Domain' }).fill('New.Example');
	await dialog.getByRole('button', { name: 'Block server' }).click();
	await expect(dialog).toBeHidden();
	await page.getByRole('button', { name: 'All servers' }).click();
	await expect(list.getByRole('button', { name: /^new\.example/ })).toContainText('Blocked');
}

async function onlyThese(page: Page, project: string, open: () => Promise<void>) {
	await open();
	const dialog = page.getByRole('dialog', { name: 'Community settings' });
	await dialog.getByRole('button', { name: 'Servers', exact: true }).click();
	await expect(dialog.getByRole('radio', { name: 'Everyone', exact: true })).toBeChecked();
	await dialog.getByRole('radio', { name: 'Only these servers' }).check();
	const field = dialog.getByRole('textbox', { name: 'Server domain' });
	await field.fill('nonsense');
	await dialog.getByRole('button', { name: 'Add' }).click();
	await expect(dialog.getByRole('alert')).toContainText('domain');
	await field.fill(' Elsewhere.Example ');
	await dialog.getByRole('button', { name: 'Add' }).click();
	await expect(dialog.getByRole('list', { name: 'Servers' })).toContainText('elsewhere.example');
	await expect(dialog.getByText('Saving shuts out 2 people who are members now.')).toBeVisible();
	await shot(page, project, 'community-servers');
	await noOverflow(page);
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog.getByRole('status')).toContainText('Saved');
	// Opened again, it is what was saved.
	await dialog.getByRole('button', { name: 'Name and pictures' }).click();
	await dialog.getByRole('button', { name: 'Servers', exact: true }).click();
	await expect(dialog.getByRole('radio', { name: 'Only these servers' })).toBeChecked();
	await expect(dialog.getByRole('list', { name: 'Servers' })).toContainText('elsewhere.example');
}

async function communitySettings(page: Page) {
	await page.locator('.community-name').click();
	await page.getByRole('menuitem', { name: 'Community settings', exact: true }).click();
}

test('a server is blocked and unblocked', async ({ page }, info) => {
	await blockAndUnblock(page, info.project.name);
});

test('a community takes only these servers', async ({ page }, info) => {
	await onlyThese(page, info.project.name, async () => {
		await page.goto('/channels/@me');
		await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Communities' }).click();
		await communitySettings(page);
	});
});

test.describe('on a wide window', () => {
	test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
	test.beforeEach(({}, info) => test.skip(info.project.name !== 'iphone', 'a wide window, once'));

	test('both pages', async ({ page }) => {
		await blockAndUnblock(page, 'wide');
		await onlyThese(page, 'wide', async () => {
			await page.goto('/channels/@me');
			await page.getByRole('navigation', { name: 'Communities' }).locator('.slot button[title]').first().click();
			await communitySettings(page);
		});
	});
});
