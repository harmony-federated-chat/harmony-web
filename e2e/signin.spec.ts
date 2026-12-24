// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Signing in with a one-time code pasted on the sign-in page, on the real backend: the app opens
// the identity provider with the code, and the next "Sign in" finds the browser signed in there.
import { expect } from '@playwright/test';
import { test } from './csp';
import { XENA, apiKey, pocketId } from './helpers';

test('a pasted one-time code signs in at the identity provider', async ({ browser }) => {
	const res = await fetch(`${pocketId}/api/users/${XENA}/one-time-access-token`, {
		method: 'POST',
		headers: { 'X-API-KEY': apiKey, 'content-type': 'application/json' },
		body: '{"ttl":"5m"}'
	});
	expect(res.ok, `one-time access token: ${res.status}`).toBe(true);
	const { token } = (await res.json()) as { token: string };

	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto('/login');
	await page.getByRole('button', { name: 'Sign in with a one-time code or link' }).click();
	await page.getByRole('textbox', { name: 'One-time link or code' }).fill(token);
	const opened = page.waitForEvent('popup');
	await page.getByRole('button', { name: 'Open', exact: true }).click();
	const idp = await opened;
	// Pocket ID redeems the code and leaves its /lc page; Xena has no passkey yet.
	await expect(idp.getByText('Set up your passkey')).toBeVisible();
	expect(new URL(idp.url()).origin).toBe(new URL(pocketId).origin);

	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
});
