// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What the end-to-end tests share: the users of the stack, signing a browser in, and sending.
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

export const pocketId = process.env.POCKET_ID_URL!;
export const apiKey = process.env.POCKET_ID_API_KEY!;
export const ALICE = process.env.ALICE_ID!;
export const BOB = process.env.BOB_ID!;
export const CAROL = process.env.CAROL_ID!;
export const DAVE = process.env.DAVE_ID!;
export const ERIN = process.env.ERIN_ID!;
export const FRANK = process.env.FRANK_ID!;
export const GRACE = process.env.GRACE_ID!;
/** Bob's name as the app shows it: the local part of his address. */
export const BOB_NAME = process.env.BOB_NAME ?? 'bob';
export const ALICE_NAME = process.env.ALICE_NAME ?? 'alice';


/** Signs the browser context in at Pocket ID the way a script can: a one-time access token
 * instead of a passkey. */
export async function idpSignIn(context: BrowserContext, user: string) {
	const res = await fetch(`${pocketId}/api/users/${user}/one-time-access-token`, {
		method: 'POST',
		headers: { 'X-API-KEY': apiKey, 'content-type': 'application/json' },
		body: '{"ttl":"5m"}'
	});
	expect(res.ok, `one-time access token: ${res.status}`).toBe(true);
	const { token } = (await res.json()) as { token: string };
	const redeemed = await context.request.post(`${pocketId}/api/one-time-access-token/${token}`);
	expect(redeemed.ok()).toBe(true);
}

/** A new browser (its own storage: a new device) signed in to the app. */
export async function device(browser: Browser, user: string): Promise<{ context: BrowserContext; page: Page }> {
	const context = await browser.newContext();
	await idpSignIn(context, user);
	const page = await context.newPage();
	page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
	await page.goto('/');
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	return { context, page };
}


export const composer = (page: Page) => page.getByRole('textbox', { name: /^Message/ });
export const timeline = (page: Page) => page.getByRole('log');

export async function send(page: Page, text: string) {
	await composer(page).fill(text);
	await composer(page).press('Enter');
}

/** The server allows five messages (edits and uploads too) per channel in five seconds: leave a gap. */
export async function slow(page: Page, text: string) {
	await send(page, text);
	await page.waitForTimeout(1500);
}

