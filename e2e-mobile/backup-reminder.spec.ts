// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The reminder of an account without a key backup, on the mock backend.
import { expect } from '@playwright/test';
import { test } from '../e2e/csp';
import { closeMenu } from './menu';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

test('no key backup: a reminder that opens it, or waits a week', async ({ page }, info) => {
	await page.addInitScript(() => localStorage.setItem('mock-no-backup', '1'));
	await page.goto('/channels/@me');
	const bar = page.getByRole('region', { name: 'Key backup reminder' });
	await expect(bar).toContainText('No key backup. If you lose your devices, you lose your old messages.');
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-backup-reminder.png` });
	// A phone comes up with the menu over the start page and its bar.
	await closeMenu(page);
	await bar.getByRole('button', { name: 'Set up' }).click();
	await expect(page).toHaveURL(/\/settings#security$/);
	// The settings say it too, without "Later".
	await expect(bar.getByRole('button', { name: 'Set up' })).toBeVisible();
	await expect(bar.getByRole('button', { name: 'Later' })).toHaveCount(0);

	await page.goto('/channels/@me');
	await closeMenu(page);
	await bar.getByRole('button', { name: 'Later' }).click();
	await expect(bar).toBeHidden();
	await page.reload();
	await expect(page.locator('.nav.open')).toBeVisible();
	await expect(bar).toBeHidden();
});
