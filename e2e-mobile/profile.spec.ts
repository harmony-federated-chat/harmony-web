// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The profile page on the mock backend: the banner is above the avatar, which overlaps its bottom
// edge and is drawn on top of it.
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

test('the profile page shows the banner behind the avatar, which sits on its bottom edge', async ({ page }, info) => {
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
	// The avatar starts inside the banner and ends below it (overlapping its bottom edge).
	expect(a.y).toBeGreaterThan(b.y);
	expect(a.y).toBeLessThan(b.y + b.height);
	expect(a.y + a.height).toBeGreaterThan(b.y + b.height);
	// ...and is what is seen where the two overlap.
	const top = await page.evaluate(
		([x, y]) => document.elementFromPoint(x, y)?.closest('[role="img"]')?.getAttribute('aria-label') ?? null,
		[a.x + a.width / 2, a.y + 4]
	);
	expect(top).toBe('Cy Okafor');
	mkdirSync(SHOTS, { recursive: true });
	await dialog.screenshot({ path: `${SHOTS}/${info.project.name}-profile.png` });
});
