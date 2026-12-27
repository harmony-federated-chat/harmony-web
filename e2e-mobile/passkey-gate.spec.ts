// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// An account without a passkey is asked to add one and cannot close that, on the mock backend.
import { expect } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

test('an account without a passkey is asked for one until it has one', async ({ page, context }, info) => {
	await context.route('https://id.example/**', (r) => r.fulfill({ body: 'passkeys' }));
	await page.addInitScript(() => localStorage.setItem('mock-no-passkey', '1'));
	await page.goto('/channels/@me');
	const dialog = page.getByRole('dialog', { name: /^Add a passkey/ });
	await expect(dialog.getByText("Without one you can't sign in again.")).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0);
	// Neither Escape (twice: the browser lets a second one through) nor a press outside.
	await page.keyboard.press('Escape');
	await page.keyboard.press('Escape');
	await page.mouse.click(5, 5);
	await expect(dialog).toBeVisible();
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-passkey-gate.png` });

	// One button, and the account it is for.
	await expect(dialog.getByRole('button')).toHaveText(['Add a passkey']);
	await expect(dialog.getByRole('heading')).toHaveText(/^Add a passkey for @\S+$/);
	const popup = page.waitForEvent('popup');
	await dialog.getByRole('button', { name: 'Add a passkey' }).click();
	const tab = await popup;
	await tab.waitForURL('https://id.example/link');
	expect(await tab.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, '']);
	await expect(dialog.getByRole('status')).toHaveText('Waiting for your passkey...');
	await page.evaluate(() => {
		const w = window as unknown as { __app: { backend: { account: { passkeys: unknown[] } } } };
		w.__app.backend.account.passkeys = [{ id: 'pk1', name: 'Laptop', created: '2026-12-27' }];
		dispatchEvent(new Event('focus'));
	});
	await expect(dialog).toBeHidden();
});

test('a session that ends takes the passkey dialog away', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('mock-no-passkey', '1'));
	await page.goto('/channels/@me');
	const dialog = page.getByRole('dialog', { name: /^Add a passkey/ });
	await expect(dialog).toBeVisible();
	await page.evaluate(() => ((window as unknown as { __app: { sessionEnded: string } }).__app.sessionEnded = 'Your session has ended.'));
	await expect(dialog).toBeHidden();
	await expect(page.getByRole('button', { name: 'Sign in again' })).toBeVisible();
});
