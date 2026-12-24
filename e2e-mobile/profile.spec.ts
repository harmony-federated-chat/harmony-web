// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The profile page on the mock backend: the banner is above the avatar, which does not overlap it.
import { expect } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

test('the profile page shows the avatar below the banner, without overlap', async ({ page }, info) => {
	await page.goto('/channels/@me');
	await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
	// Cy has a banner and a picture in the mock.
	await page.evaluate(() => (window as unknown as { __app: { openProfile(u: string): void } }).__app.openProfile('u-cy'));
	const dialog = page.getByRole('dialog', { name: 'Profile' });
	await expect(dialog).toBeVisible();
	const banner = dialog.locator('.banner img');
	await expect(banner).toBeVisible();
	await expect(dialog.getByRole('img', { name: 'Cy Okafor' }).locator('img')).toBeVisible();
	const b = (await dialog.locator('.banner').boundingBox())!;
	const a = (await dialog.getByRole('img', { name: 'Cy Okafor' }).boundingBox())!;
	// The avatar sits below the banner with a gap, not over it (desktop `view_profile.rs`).
	expect(a.y).toBeGreaterThanOrEqual(b.y + b.height);
	mkdirSync(SHOTS, { recursive: true });
	await dialog.screenshot({ path: `${SHOTS}/${info.project.name}-profile.png` });
});
