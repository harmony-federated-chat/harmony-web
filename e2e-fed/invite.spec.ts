// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Invites across two servers (UX 2a): a community of another server stays after a reload (U1), and
// an invite link opened signed out leads to the person's own server (U3).
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { authenticator, stepUp } from '../e2e/helpers';
import { community, device, idpSignIn, origin } from './helpers';

// The people here are in no other test: a second sign-in would wait for approval.

const there = async (page: Page) => {
	await expect(page.getByRole('heading', { name: 'lounge', exact: true }).or(page.getByRole('button', { name: 'Join voice channel lounge' })).first()).toBeVisible();
	await expect(page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: /^Fed voice/ })).toBeVisible();
};

/** Approves the waiting sign-in of `second` on `first`, which confirms with a new passkey at the
 * identity provider of the person's server (b). */
async function approve(first: Page, second: Page) {
	const notice = first.getByRole('region', { name: 'New sign-ins' });
	await notice.getByRole('button', { name: 'Approve', exact: true }).click();
	await expect(notice.getByLabel('Comparison code')).toBeVisible();
	const setup = await first.context().newPage();
	const key = await authenticator(setup);
	await setup.goto(`${process.env.FED_POCKET_B}/settings/account`);
	await setup.getByRole('button', { name: /add passkey/i }).click();
	const credentials = async () => (await key.cdp.send('WebAuthn.getCredentials', { authenticatorId: key.authenticatorId })).credentials;
	await expect.poll(async () => (await credentials()).length).toBeGreaterThan(0);
	const passkeys = await credentials();
	await setup.close();
	await stepUp(first, passkeys, () => notice.getByRole('button', { name: 'It matches, approve' }).click());
	await expect(second.getByRole('heading', { name: 'Waiting for approval' })).toHaveCount(0, { timeout: 60_000 });
}

test('a community of another server is still there after a reload, also in a second browser', async ({ browser }) => {
	test.setTimeout(240_000);
	const { k } = await community(browser, 'bodil', 'anja');
	const channel = k.page.url();
	expect(channel.startsWith(origin('b'))).toBe(true);
	await there(k.page);
	await k.page.reload();
	await there(k.page);
	await expect(k.page.getByText('This channel does not exist.')).toHaveCount(0);

	const second = await device(browser, 'bodil', undefined, true);
	await expect(second.page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible();
	await approve(k.page, second.page);
	await second.page.goto(channel);
	await there(second.page);

	await second.page.goto(`${origin('b')}/channels/01GONE00000000000000000000/01GONE00000000000000000000`);
	await expect(second.page.getByText('This channel does not exist.')).toBeVisible();
	await second.page.getByRole('link', { name: 'Go to the start page' }).click();
	await expect(second.page).toHaveURL(`${origin('b')}/channels/@me`);
});

test('an invite link opened signed out shows the invitation and leads to the own server', async ({ browser }) => {
	test.setTimeout(240_000);
	const { invite } = await community(browser, 'arild');
	const code = invite.split('/invite/')[1];
	const a = new URL(origin('a')).host;
	const b = new URL(origin('b')).host;

	// Britt (of b) is signed in at b's identity provider, not at a.
	const context = await browser.newContext({ ignoreHTTPSErrors: true });
	await idpSignIn(context, 'britt');
	const page = await context.newPage();
	const toB: string[] = [];
	page.on('request', (r) => {
		if (new URL(r.url()).host === b) toB.push(r.url());
	});
	await page.goto(`${origin('a')}/invite/nothing-here`);
	await expect(page.getByRole('heading', { name: 'This invite does not work' })).toBeVisible();
	await page.goto(invite);
	await expect(page.getByRole('heading', { name: 'Fed voice' })).toBeVisible();
	await expect(page.getByText('arild Test invited you to join')).toBeVisible();
	await expect(page.getByTestId('invite-host')).toHaveText(`on ${a}`);
	await expect(page.getByRole('link', { name: 'I have an account here' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'I am new here' })).toHaveAttribute('href', `/invite/${code}/signup`);
	await expect(page.locator('code')).toHaveText(invite);

	const field = page.getByLabel('I have an account on another server');
	await field.fill('http://elsewhere.example/x');
	await field.press('Enter');
	await expect(page.getByRole('alert')).toContainText('This address is not secure. Use https://.');
	expect(toB).toEqual([]);

	await field.fill(`britt@${b}`);
	await page.getByRole('button', { name: 'Continue' }).click();
	// At b: signed out there, so the sign-in comes first; no account is offered for a's code.
	await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
	await expect(page.getByText('Create one with this invite')).toHaveCount(0);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page).toHaveURL(`${origin('b')}/invite/${code}?host=${encodeURIComponent(a)}`);
	await expect(page.getByRole('heading', { name: 'Fed voice' })).toBeVisible();
	await page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(page).toHaveURL(new RegExp(`^${origin('b')}/channels/[^@/]+/[^/]+$`));

	// With an account at a: the usual sign-in, and the invitation is open again, not accepted.
	const own = await browser.newContext({ ignoreHTTPSErrors: true });
	await idpSignIn(own, 'arvid');
	const arvid = await own.newPage();
	await arvid.goto(invite);
	await arvid.getByRole('link', { name: 'I have an account here' }).click();
	await arvid.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(arvid.getByRole('button', { name: 'Accept invite' })).toBeVisible();
	expect(arvid.url()).toBe(invite);
});
