// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Nobody is without a passkey, from the app through the server to the real Pocket ID. The server
// of this test requires one (scripts/e2e.sh).
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { addPasskeys, apiKey, authenticator, device, idpPasskey, idpSignIn, person, pocketId } from './helpers';

/** Takes every passkey of a user away, as an administrator of Pocket ID does. */
async function removePasskeys(user: string) {
	const url = `${pocketId}/api/users/${user}/webauthn-credentials`;
	const headers = { 'X-API-KEY': apiKey };
	const list = (await (await fetch(url, { headers })).json()) as { id: string }[];
	expect(list.length).toBeGreaterThan(0);
	for (const { id } of list) expect((await fetch(`${url}/${id}`, { method: 'DELETE', headers })).ok).toBe(true);
}

const passkeyCount = async (user: string) =>
	((await (await fetch(`${pocketId}/api/users/${user}/webauthn-credentials`, { headers: { 'X-API-KEY': apiKey } })).json()) as unknown[]).length;

const home = (page: Page) => page.getByRole('heading', { name: 'Direct messages', level: 2 });

/** The app's look at the account's passkeys. */
const looked = (page: Page) => page.waitForResponse((r) => r.url().endsWith('/me/passkeys') && r.ok());

/** Adds a passkey on the Pocket ID page in `page`; returns the authenticator's credentials. */
async function addPasskey(page: Page) {
	const { cdp, authenticatorId } = await authenticator(page);
	await page.getByRole('button', { name: /add passkey/i }).click();
	const credentials = async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials;
	await expect.poll(async () => (await credentials()).length).toBeGreaterThan(0);
	return credentials();
}

test('a signed-in account without a passkey adds one through the one-time link, and signs in with it', async ({ browser }) => {
	const user = person('pelle').id;
	// A sign-in needs a passkey, so the session is made with one, which is then removed.
	const first = await browser.newContext();
	await idpSignIn(first, user);
	await idpPasskey(first);
	await first.close();
	const { context, page } = await device(browser, user);
	await expect(home(page)).toBeVisible();
	await removePasskeys(user);
	// The sign-in at Pocket ID has run out, the case the link is for.
	const session = /access_token$/;
	expect((await context.cookies()).map((c) => c.name)).toContainEqual(expect.stringMatching(session));
	await context.clearCookies({ name: session });
	await page.reload();

	const dialog = page.getByRole('dialog', { name: 'Add a passkey for @pelle' });
	await expect(dialog).toBeVisible();
	const opened = page.waitForEvent('popup');
	await dialog.getByRole('button', { name: 'Add a passkey' }).click();
	const idp = await opened;
	await expect(idp.getByText('Set up your passkey')).toBeVisible();
	expect(new URL(idp.url()).origin).toBe(new URL(pocketId).origin);
	const credentials = await addPasskey(idp);
	await expect.poll(() => passkeyCount(user)).toBe(1);
	// By itself: nothing is pressed in the app.
	await expect(dialog).toBeHidden();
	await idp.close();

	await page.goto('/settings');
	await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Sign out' }).click();
	await page.getByRole('button', { name: 'Sign out anyway' }).click();
	const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
	await expect(signIn).toBeVisible();
	// Only the passkey is left to sign in with.
	await context.clearCookies();
	const key = await authenticator(page);
	for (const credential of credentials) await key.cdp.send('WebAuthn.addCredential', { authenticatorId: key.authenticatorId, credential });
	await signIn.click();
	await expect(page).toHaveURL((url) => url.origin === new URL(pocketId).origin);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	// The browser is a new device after the sign-out, and there is no other one to approve it.
	await page.getByRole('button', { name: 'Continue without old messages' }).click();
	// As it was left by the sign-in: Pocket ID refuses a sign counter that does not grow.
	const { credentials: used } = await key.cdp.send('WebAuthn.getCredentials', { authenticatorId: key.authenticatorId });
	// As on a phone that opens the way back somewhere else: the page that asked is gone, and the
	// window that comes back was not opened by it. The confirmation is kept for the next press.
	const opened = page.waitForEvent('popup');
	await page.getByRole('button', { name: 'Yes, continue without them' }).click();
	const popup = await opened;
	await popup.addInitScript(() => void (window.opener = null));
	await popup.waitForLoadState();
	await addPasskeys(await authenticator(popup), used);
	await page.reload();
	await popup.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(popup.getByText('Press the same button once more to finish.')).toBeVisible({ timeout: 60_000 });
	expect(new URL(popup.url()).search, 'the proof does not stay in the address').toBe('');
	await popup.close();
	await page.getByRole('button', { name: 'Continue without old messages' }).click();
	const look = looked(page);
	await page.getByRole('button', { name: 'Yes, continue without them' }).click();
	await look;
	await expect(home(page)).toBeVisible();
	await expect(page.getByRole('dialog', { name: /passkey/i })).toBeHidden();
});

test('a new sign-in without a passkey waits on the server page until there is one', async ({ browser }) => {
	const user = person('pernille').id;
	const { context, page } = await device(browser, user);
	const heading = page.getByRole('heading', { name: 'Add a passkey' });
	await expect(heading).toBeVisible();
	// "Continue" without one comes back here.
	const again = page.waitForResponse((r) => r.url().includes('/auth/add-passkey'));
	await page.getByRole('link', { name: 'Continue' }).click();
	await again;
	await expect(heading).toBeVisible();

	const opened = context.waitForEvent('page');
	await page.getByRole('link', { name: 'Add a passkey' }).click();
	const idp = await opened;
	await addPasskey(idp);
	await expect.poll(() => passkeyCount(user)).toBe(1);
	await idp.close();

	const look = looked(page);
	await page.getByRole('link', { name: 'Continue' }).click();
	await look;
	await expect(home(page)).toBeVisible();
	await expect(page.getByRole('dialog', { name: /passkey/i })).toBeHidden();
});
