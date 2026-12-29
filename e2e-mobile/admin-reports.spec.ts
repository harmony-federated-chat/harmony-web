// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The administration's report inbox and communities, and reporting a server, on the mock backend:
// on the phones, and once on a wide window. Pictures go to SHOTS_DIR.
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

async function administration(page: Page, tab: RegExp) {
	await page.goto('/settings');
	await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Administration' }).click();
	await page.getByRole('tab', { name: tab }).click();
}

async function inbox(page: Page, project: string) {
	await administration(page, /^Reports/);
	await expect(page.getByRole('tab', { name: /^Reports/ })).toContainText('4');
	const list = page.getByRole('list', { name: 'Reports' });
	await expect(list.getByRole('button')).toHaveCount(4);
	await shot(page, project, 'reports');
	await noOverflow(page);

	await list.getByRole('button', { name: /^Spam.*gus@/ }).click();
	const detail = page.getByTestId('report-detail');
	await expect(detail).toContainText('Free prizes');
	await expect(detail.getByRole('button', { name: 'Block elsewhere.example' })).toBeVisible();
	await shot(page, project, 'report');
	await noOverflow(page);
	await detail.getByRole('button', { name: 'Close community' }).click();
	const closing = page.getByRole('dialog', { name: 'Close community' });
	await expect(closing).toContainText('Nothing is deleted.');
	await shot(page, project, 'closing');
	await noOverflow(page);
	await closing.getByRole('button', { name: 'Close community' }).click();
	await expect(detail.getByRole('status')).toContainText('Closed Fediverse Café.');
	await detail.getByRole('button', { name: 'Mark as dealt with' }).click();
	await expect(detail.getByRole('button', { name: 'Open again' })).toBeVisible();
	await page.getByRole('button', { name: 'All reports' }).click();
	await expect(list.getByRole('button')).toHaveCount(3);

	await list.getByRole('button', { name: /^Message request/ }).click();
	await expect(detail).toContainText('only the person who got it can read it');
	await detail.getByRole('button', { name: 'Block chat.example.net' }).click();
	await page.getByRole('dialog', { name: 'Block a server' }).getByRole('button', { name: 'Block server' }).click();
	await expect(detail.getByRole('status')).toContainText('Blocked chat.example.net.');
	await page.getByRole('button', { name: 'All reports' }).click();

	await list.getByRole('button', { name: /^Harassment/ }).click();
	await expect(detail.getByRole('button', { name: /^Block/ })).toHaveCount(0);
	await detail.getByRole('button', { name: 'Show person' }).click();
	await expect(page.getByRole('tab', { name: 'People' })).toHaveAttribute('aria-selected', 'true');
	await expect(page.locator('[aria-label="Selected user"]')).toContainText('Ada Lindqvist');
}

async function communities(page: Page, project: string) {
	await administration(page, /^Communities/);
	const list = page.getByRole('list', { name: 'Communities' });
	await expect(list.getByRole('button', { name: /^Coin Doubling/ })).toContainText('Closed');
	await shot(page, project, 'communities');
	await noOverflow(page);

	await list.getByRole('button', { name: /^Left Behind/ }).click();
	await expect(page.getByRole('button', { name: 'Open again' })).toHaveCount(0);
	await page.getByRole('button', { name: 'All communities' }).click();

	await list.getByRole('button', { name: /^Coin Doubling/ }).click();
	await page.getByRole('button', { name: 'Delete for good' }).click();
	const dialog = page.getByRole('dialog', { name: 'Delete for good' });
	await expect(dialog.getByRole('button', { name: 'Delete for good' })).toBeDisabled();
	await dialog.getByRole('textbox').fill('Coin Doubling');
	await shot(page, project, 'deleting');
	await noOverflow(page);
	await dialog.getByRole('button', { name: 'Delete for good' }).click();
	await expect(list.getByRole('button', { name: /^Coin Doubling/ })).toHaveCount(0);
}

async function reportServer(page: Page, project: string) {
	// A community with people from other servers: the card opens from a message's author.
	await page.goto('/channels/co-cafe');
	await page.getByRole('button', { name: 'Gus Almeida', exact: true }).first().click();
	const card = page.getByTestId('profile-card');
	await card.getByRole('button', { name: 'More' }).click();
	await card.getByRole('menuitem', { name: 'Report this server' }).click();
	const dialog = page.getByRole('dialog', { name: 'Report this server' });
	await expect(dialog).toContainText('Goes to the administrator of harmony.example.');
	await shot(page, project, 'report-server');
	await noOverflow(page);
	await dialog.getByRole('button', { name: 'Report', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Reported.' })).toBeVisible();
}

test('reports are listed and handled', async ({ page }, info) => {
	await inbox(page, info.project.name);
});

test('communities are closed and deleted', async ({ page }, info) => {
	await communities(page, info.project.name);
});

test('a server is reported', async ({ page }, info) => {
	await reportServer(page, info.project.name);
});

test.describe('on a wide window', () => {
	test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
	test.beforeEach(({}, info) => test.skip(info.project.name !== 'iphone', 'a wide window, once'));

	test('the inbox and the communities', async ({ page }) => {
		await inbox(page, 'wide');
		await communities(page, 'wide');
	});
});
