// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What the end-to-end tests share: the users of the stack, signing a browser in, and sending.
import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';

export const pocketId = process.env.POCKET_ID_URL!;
export const apiKey = process.env.POCKET_ID_API_KEY!;
export const ALICE = process.env.ALICE_ID!;
export const BOB = process.env.BOB_ID!;
export const CAROL = process.env.CAROL_ID!;
export const DAVE = process.env.DAVE_ID!;
export const ERIN = process.env.ERIN_ID!;
export const FRANK = process.env.FRANK_ID!;
export const GRACE = process.env.GRACE_ID!;
export const HEIDI = process.env.HEIDI_ID!;
export const IVAN = process.env.IVAN_ID!;
export const JUDY = process.env.JUDY_ID!;
export const NIAJ = process.env.NIAJ_ID!;
export const KATE = process.env.KATE_ID!;
export const LEO = process.env.LEO_ID!;
export const MIA = process.env.MIA_ID!;
export const NOAH = process.env.NOAH_ID!;
export const OSCAR = process.env.OSCAR_ID!;
export const PIA = process.env.PIA_ID!;
export const QUINN = process.env.QUINN_ID!;
export const RUBY = process.env.RUBY_ID!;
export const SAM = process.env.SAM_ID!;
export const TINA = process.env.TINA_ID!;
export const UMA = process.env.UMA_ID!;
export const VICTOR = process.env.VICTOR_ID!;
export const WENDY = process.env.WENDY_ID!;
export const XENA = process.env.XENA_ID!;
export const YARA = process.env.YARA_ID!;
export const ZOE = process.env.ZOE_ID!;
export const VERA = process.env.VERA_ID!;
export const WALT = process.env.WALT_ID!;
export const PAUL = process.env.PAUL_ID!;
export const SVEN = process.env.SVEN_ID!;
/** A server administrator (a Pocket ID administrator). */
export const ADMIN = process.env.ADMIN_ID!;
/** Bob's name as the app shows it: the display name of his profile (his account's name). */
export const BOB_NAME = process.env.BOB_NAME ?? 'bob Test';
export const ALICE_NAME = process.env.ALICE_NAME ?? 'alice Test';


/** A user of scripts/e2e.sh by username: the id, and the name the app shows. */
export const person = (name: string) => ({ id: process.env[`${name.toUpperCase()}_ID`]!, name: `${name} Test` });

/** Whose each browser context is, and when each user last sent. */
const owners = new WeakMap<BrowserContext, string>();
const sent = new Map<string, number[]>();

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
	expect(redeemed.ok(), `redeem the access token of ${user}: ${redeemed.status()} ${(await redeemed.text()).slice(0, 200)}`).toBe(true);
}

/** A new browser (its own storage: a new device) signed in to the app. */
export async function device(browser: Browser, user: string, options?: Parameters<Browser['newContext']>[0]): Promise<{ context: BrowserContext; page: Page }> {
	const context = await browser.newContext(options);
	owners.set(context, user);
	await idpSignIn(context, user);
	const page = await context.newPage();
	page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
	await page.goto('/');
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	return { context, page };
}


export const composer = (page: Page | Locator) => page.getByRole('textbox', { name: /^Message/ });
export const timeline = (page: Page) => page.getByRole('log');

/** Whose device a page, or a part of one, is. */
const userOf = (at: Page | Locator) => owners.get(('page' in at ? at.page() : at).context()) ?? '';

export async function send(page: Page | Locator, text: string) {
	const user = userOf(page);
	sent.set(user, [...(sent.get(user) ?? []), Date.now()].slice(-5));
	await composer(page).fill(text);
	await composer(page).press('Enter');
}

/** Waits until the server would take `count` more messages of the page's user. It allows five
 * messages (edits and uploads too) per channel in five seconds; the sends here are counted over all
 * channels and 5.5 seconds, to be on the safe side. */
export async function room(page: Page, count: number) {
	const nth = (sent.get(userOf(page)) ?? []).at(count - 6);
	if (nth !== undefined) await page.waitForTimeout(Math.max(0, nth + 5500 - Date.now()));
}

/** Sends when the server's limit allows it, leaving room for an edit too, and waits until the
 * message has left. */
export async function slow(page: Page, text: string) {
	await room(page, 2);
	await send(page, text);
	await expect(composer(page)).toHaveValue('');
	await expect(timeline(page).locator('.msg.pending')).toHaveCount(0);
}

/** A virtual authenticator (Chromium's WebAuthn testing API) on `page`, with PRF support. */
export async function authenticator(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('WebAuthn.enable');
	const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
		options: {
			protocol: 'ctap2',
			transport: 'internal',
			hasResidentKey: true,
			hasUserVerification: true,
			isUserVerified: true,
			automaticPresenceSimulation: true,
			hasPrf: true
		}
	});
	return { cdp, authenticatorId };
}

/** Registers a passkey for the signed-in Pocket ID user in `context`; returns its credentials,
 * to put on the authenticator of another page (each page has its own). */
export async function idpPasskey(context: BrowserContext) {
	const page = await context.newPage();
	const { cdp, authenticatorId } = await authenticator(page);
	await page.goto(`${pocketId}/settings/account`);
	await page.getByRole('button', { name: /add passkey/i }).click();
	await expect
		.poll(async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials.length)
		.toBeGreaterThan(0);
	const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
	await page.close();
	return credentials;
}

/** The latest state of each passkey (credential ID to credential). The identity provider refuses a
 * sign counter that does not grow, and every popup has an authenticator of its own, so the credential
 * is put on it as it was left by the last popup. */
const latest = new Map<string, Awaited<ReturnType<typeof idpPasskey>>[number]>();

export async function addPasskeys(key: Awaited<ReturnType<typeof authenticator>>, passkeys: Awaited<ReturnType<typeof idpPasskey>>) {
	key.cdp.on('WebAuthn.credentialAsserted', (e) => latest.set(e.credential.credentialId, e.credential));
	for (const credential of passkeys) {
		await key.cdp.send('WebAuthn.addCredential', { authenticatorId: key.authenticatorId, credential: latest.get(credential.credentialId) ?? credential });
	}
}

/** A sensitive action: `trigger` makes the app open the step-up popup, where Alice signs in
 * with her passkey (`passkeys`, from `idpPasskey`). */
export async function stepUp(page: Page, passkeys: Awaited<ReturnType<typeof idpPasskey>>, trigger: () => Promise<void>) {
	const popupPromise = page.waitForEvent('popup');
	await trigger();
	const popup = await popupPromise;
	await popup.waitForLoadState();
	const key = await authenticator(popup);
	await addPasskeys(key, passkeys);
	const closed = popup.waitForEvent('close', { timeout: 60_000 });
	await popup.getByRole('button', { name: 'Sign in', exact: true }).click();
	await closed;
}

/** A sensitive action that may or may not ask for the sign-in confirmation: `trigger` starts it,
 * `done` resolves when the page shows it finished. If the step-up popup opens meanwhile, it is
 * confirmed with `passkeys` first. */
export async function maybeStepUp(page: Page, passkeys: Awaited<ReturnType<typeof idpPasskey>>, trigger: () => Promise<void>, done: () => Promise<void>) {
	const popupPromise = page.waitForEvent('popup', { timeout: 0 }).catch(() => null);
	await trigger();
	const first = await Promise.race([popupPromise, done().then(() => null)]);
	if (!first) return;
	await first.waitForLoadState();
	const key = await authenticator(first);
	await addPasskeys(key, passkeys);
	const closed = first.waitForEvent('close', { timeout: 60_000 });
	await first.getByRole('button', { name: 'Sign in', exact: true }).click();
	await closed;
	await done();
}

/** Opens the menu under the community's name. */
export const openCommunityMenu = (page: Page) => page.locator('.community-name').click();

/** Chooses something from the menu under the community's name. */
export async function fromCommunityMenu(page: Page, action: string) {
	await openCommunityMenu(page);
	await page.getByRole('menuitem', { name: action, exact: true }).click();
}
