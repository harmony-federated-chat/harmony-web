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
	await page.getByRole('button', { name: 'Enter a code from my other device' }).click();
	await page.getByRole('textbox', { name: 'Code or link' }).fill(token);
	const opened = page.waitForEvent('popup');
	await page.getByRole('button', { name: 'Open', exact: true }).click();
	const idp = await opened;
	// Pocket ID redeems the code and leaves its /lc page; Xena has no passkey yet.
	await expect(idp.getByText('Set up your passkey')).toBeVisible();
	expect(new URL(idp.url()).origin).toBe(new URL(pocketId).origin);

	await expect(page.getByRole('heading', { name: 'Finish in the new tab' })).toBeFocused();
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
});

for (const [size, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 360, height: 740 }]] as const) {
	test(`the sign-in page at ${size} width: plain words, and the code field is ready to type in`, async ({ browser }) => {
		const context = await browser.newContext({ viewport });
		const page = await context.newPage();
		await page.goto('/login');
		await expect(page.getByText('Chat with your communities and friends.', { exact: true })).toBeVisible();
		await expect(page.locator('main')).not.toContainText(/polyproto|home server|identity provider|harmony-chat/i);
		await expect(page.getByRole('button', { name: 'Show a code to approve on my other device' })).toBeVisible();
		// By the keyboard.
		await page.getByRole('button', { name: 'Enter a code from my other device' }).press('Enter');
		await expect(page.getByRole('heading', { name: 'Enter a code from my other device' })).toBeVisible();
		const field = page.getByRole('textbox', { name: 'Code or link' });
		await expect(field).toBeFocused();
		const [input, open, form] = await Promise.all(
			[field, page.getByRole('button', { name: 'Open', exact: true }), page.locator('form')].map(async (l) => (await l.boundingBox())!)
		);
		expect(open.width).toBeLessThan(100);
		expect(input.width).toBeGreaterThan(form.width - open.width - 16);
		await page.screenshot({ path: `test-results/login-${size}.png` });
		await context.close();
	});
}

// Over plain http only localhost names are served; the client library sends nothing elsewhere.
test('signing in over plain http to another address says to use https', async ({ browser, baseURL }) => {
	const url = new URL('/login', baseURL);
	url.hostname = '127.0.0.1';
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(url.href);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page.getByRole('alert')).toHaveText('This address is not secure. Use https://.');
});

// Nor is the page of a one-time code opened there.
test('a one-time code over plain http to another address says to use https', async ({ browser, baseURL }) => {
	const url = new URL('/login', baseURL);
	url.hostname = '127.0.0.1';
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(url.href);
	await page.getByRole('button', { name: 'Enter a code from my other device' }).click();
	await page.getByRole('textbox', { name: 'Code or link' }).fill('abcd-efgh');
	await page.getByRole('button', { name: 'Open', exact: true }).click();
	await expect(page.getByRole('alert')).toHaveText('This address is not secure. Use https://.');
	expect(context.pages()).toHaveLength(1);
});
