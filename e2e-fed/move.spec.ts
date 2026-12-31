// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A whole move between two servers: the old account (a) owns a community there and has a role in
// one of b; after "Finish a move" the new account (b) has both, and the old one neither.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { authenticator, fromCommunityMenu, stepUp } from '../e2e/helpers';
import { device, origin } from './helpers';

// The people here are in no other test: a second sign-in would wait for approval.

const rail = (page: Page) => page.getByRole('navigation', { name: 'Communities' });
const listed = (page: Page, name: string) => rail(page).getByRole('button', { name: new RegExp(`^${name}`) });

async function create(page: Page, name: string): Promise<string> {
	await rail(page).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill(name);
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await expect(listed(page, name)).toBeVisible();
	await page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await page.getByLabel('Invite link').inputValue();
	await page.keyboard.press('Escape');
	return invite;
}

/** The member list's entry of `who`, which opens the profile. */
async function member(page: Page, who: string) {
	const list = page.getByRole('complementary', { name: 'Members' });
	const entry = list.getByRole('button', { name: new RegExp(`^${who}, .*(open profile|you)$`) });
	// The list may still be on its way, open by itself: toggled only when it stays away.
	await expect(async () => {
		if (!(await list.isVisible())) await page.getByRole('button', { name: 'Toggle member list' }).click();
		await expect(entry).toBeVisible({ timeout: 10_000 });
	}).toPass({ timeout: 60_000 });
	return entry;
}

/** A passkey at a's identity provider, which the confirmation in the browser takes. */
async function passkey(page: Page) {
	const setup = await page.context().newPage();
	const key = await authenticator(setup);
	await setup.goto(`${process.env.FED_POCKET_A}/settings/account`);
	await setup.getByRole('button', { name: /add passkey/i }).click();
	const credentials = async () => (await key.cdp.send('WebAuthn.getCredentials', { authenticatorId: key.authenticatorId })).credentials;
	await expect.poll(async () => (await credentials()).length).toBeGreaterThan(0);
	const passkeys = await credentials();
	await setup.close();
	return passkeys;
}

test('a move takes the communities, the ownership and the role to the new account', async ({ browser }) => {
	test.setTimeout(300_000);
	const b = new URL(origin('b')).host;
	const old = await device(browser, 'tora');
	await create(old.page, 'Own place');
	const owner = await device(browser, 'liv');
	const invite = await create(owner.page, 'Role place');

	await rail(old.page).getByRole('button', { name: 'Join with an invite' }).click();
	await old.page.getByLabel('Invite link or code').fill(invite);
	await old.page.getByRole('button', { name: 'Continue' }).click();
	await old.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(listed(old.page, 'Role place')).toBeVisible();

	// A role there, which the old account gets.
	await fromCommunityMenu(owner.page, 'Community settings');
	const settings = owner.page.getByRole('dialog', { name: 'Community settings' });
	await settings.getByRole('button', { name: 'Roles', exact: true }).click();
	await settings.getByLabel('New role name').fill('Helpers');
	await settings.getByRole('button', { name: 'Add', exact: true }).click();
	await settings.getByRole('checkbox', { name: /^Manage channels/ }).check();
	await settings.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(settings.getByText('Saved.')).toBeVisible();
	await owner.page.keyboard.press('Escape');
	await (await member(owner.page, 'tora Test')).click();
	await owner.page.getByRole('button', { name: 'Add role' }).click();
	await owner.page.getByRole('menuitem', { name: 'Helpers' }).click();
	await expect(owner.page.getByRole('button', { name: 'Remove Helpers' })).toBeVisible();

	const next = await device(browser, 'tove');

	// The old account starts the move.
	const passkeys = await passkey(old.page);
	await old.page.goto(`${origin('a')}/settings`);
	await old.page.getByRole('button', { name: 'Move my account...' }).click();
	const start = old.page.getByRole('dialog', { name: 'Move my account' });
	await start.getByRole('textbox', { name: 'New account' }).fill(`tove@${b}`);
	await start.getByRole('button', { name: 'Continue', exact: true }).click();
	await stepUp(old.page, passkeys, () => start.getByRole('button', { name: 'Continue in browser' }).click());
	const link = (await start.getByRole('link', { name: `Open ${b}` }).getAttribute('href'))!;
	await start.getByRole('button', { name: 'Done' }).click();
	await old.page.getByRole('link', { name: 'Back to chat' }).click();

	// The new account finishes it, by the link.
	await next.page.goto(link);
	const finish = next.page.getByRole('dialog', { name: 'Finish a move' });
	await finish.getByRole('button', { name: 'Confirm the move' }).click();
	await expect(finish.getByText('2 communities came along')).toBeVisible({ timeout: 90_000 });
	await expect(finish.getByRole('button', { name: 'Try again' })).toHaveCount(0);
	await finish.getByRole('button', { name: 'Done' }).click();
	await next.page.getByRole('link', { name: 'Back to chat' }).click();

	// Both are there, without a reload.
	await expect(listed(next.page, 'Own place')).toBeVisible();
	await listed(next.page, 'Role place').click();
	await (await member(next.page, 'tove Test')).click();
	await expect(next.page.getByRole('list', { name: 'Roles' }).getByText('Helpers')).toBeVisible();
	await next.page.keyboard.press('Escape');
	await listed(next.page, 'Own place').click();
	await fromCommunityMenu(next.page, 'Leave community');
	await expect(next.page.getByRole('heading', { name: 'You cannot leave Own place' }).or(next.page.getByText('You cannot leave Own place')).first()).toBeVisible();

	// The old account has neither, also after a reload.
	for (const name of ['Own place', 'Role place']) await expect(listed(old.page, name)).toHaveCount(0);
	for (let i = 0; i < 2; i++) {
		await old.page.reload();
		await expect(old.page.getByRole('heading', { name: 'Direct messages', level: 2 }).or(rail(old.page)).first()).toBeVisible();
		// The list is read from each server: give a late answer the time to show.
		await old.page.waitForTimeout(5_000);
		for (const name of ['Own place', 'Role place']) await expect(listed(old.page, name)).toHaveCount(0);
	}
});
