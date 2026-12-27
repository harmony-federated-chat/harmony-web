// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// "Trust only this device" in the settings, and "Continue without old messages" on a device that
// waits for approval, on the mock backend.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

async function shot(page: Page, info: { project: { name: string } }, name: string) {
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
}

test('trust only this device: below the list, apart from signing out, and in short points', async ({ page }, info) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Sessions', exact: true }).click();
	const trust = page.getByRole('button', { name: 'Trust only this device' });
	await expect(page.getByText('Use this if you think somebody else got into your account.')).toBeVisible();
	// The list is there, so nothing moves while it is measured.
	await expect(page.getByRole('button', { name: /^Sign out / }).first()).toBeVisible();
	const others = page.getByRole('button', { name: 'Sign out all other devices' });
	const last = page.locator('ul.list').first().locator('li').last();
	// The list still grows while the devices load.
	await expect(async () => {
		expect((await trust.boundingBox())!.y).toBeGreaterThan((await last.boundingBox())!.y);
		expect((await others.boundingBox())!.y).toBeLessThan((await last.boundingBox())!.y);
	}).toPass({ timeout: 10_000 });
	await trust.scrollIntoViewIfNeeded();
	await shot(page, info, 'trust-1-button');
	await trust.click();
	const dialog = page.getByRole('dialog', { name: 'Trust only this device?' });
	await expect(dialog.getByRole('listitem')).toHaveText([
		"Your other devices can't read your messages until you approve them again.",
		'Your contacts can see that you did this.',
		'This device can still read what it can read now.'
	]);
	await shot(page, info, 'trust-2-dialog');
});

test('a device that waits for approval can continue without old messages', async ({ page }, info) => {
	await page.goto('/channels/@me');
	await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
	await page.evaluate(() => ((window as unknown as { __app: { approvalUi: { state: string } } }).__app.approvalUi.state = 'waiting'));
	await expect(page.getByText('No device and no recovery code?')).toBeVisible();
	await page.getByRole('button', { name: 'Continue without old messages' }).click();
	await expect(page.getByRole('listitem').filter({ hasText: 'Old messages may stay unreadable here.' })).toBeVisible();
	const yes = page.getByRole('button', { name: 'Yes, continue without them' });
	await yes.scrollIntoViewIfNeeded();
	await shot(page, info, 'trust-3-waiting');
});
