// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Invites across two servers (UX 2a): a community of another server stays after a reload (U1), and
// an invite link opened signed out leads to the person's own server (U3).
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { authenticator, stepUp } from '../e2e/helpers';
import { community, device, origin } from './helpers';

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
	const { k } = await community(browser, 'bea', 'aino');
	const channel = k.page.url();
	expect(channel.startsWith(origin('b'))).toBe(true);
	await there(k.page);
	await k.page.reload();
	await there(k.page);
	await expect(k.page.getByText('This channel does not exist.')).toHaveCount(0);

	const second = await device(browser, 'bea', undefined, true);
	await expect(second.page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible();
	await approve(k.page, second.page);
	await second.page.goto(channel);
	await there(second.page);

	await second.page.goto(`${origin('b')}/channels/01GONE00000000000000000000/01GONE00000000000000000000`);
	await expect(second.page.getByText('This channel does not exist.')).toBeVisible();
	await second.page.getByRole('link', { name: 'Go to the start page' }).click();
	await expect(second.page).toHaveURL(`${origin('b')}/channels/@me`);
});
