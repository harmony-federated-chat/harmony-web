// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A whole move between two servers: the old account (a) owns a community there and has a role in
// one of b; after "Finish a move" the new account (b) has both and can talk in them, and the old
// one has none of them.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { authenticator, composer, fromCommunityMenu, send, stepUp, timeline } from '../e2e/helpers';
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

async function join(page: Page, invite: string, name: string) {
	await rail(page).getByRole('button', { name: 'Join with an invite' }).click();
	await page.getByLabel('Invite link or code').fill(invite);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(listed(page, name)).toBeVisible();
}

/** Opens the community's text channel. */
async function open(page: Page, name: string) {
	await listed(page, name).click();
	// Until the header is its, the field on screen is still the last community's.
	await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
	await expect(page.getByRole('log', { name: 'Messages in general' })).toBeVisible();
	await expect(composer(page)).toBeVisible();
}

const reads = (page: Page, text: string) => expect.soft(timeline(page).getByText(text), `"${text}" is read`).toBeVisible({ timeout: 60_000 });

/** Sends and waits until it has left this device, readable. */
async function writes(page: Page, text: string) {
	await send(page, text);
	await reads(page, text);
	await expect.soft(page.locator('.msg.pending'), `"${text}" has left`).toHaveCount(0, { timeout: 60_000 });
	await expect.soft(composer(page), `"${text}" is not left in the field`).toHaveValue('');
}

/** Sends where no other member is online: the device gets into the group by itself, at once. */
async function writesAlone(page: Page, text: string) {
	await send(page, text);
	await expect(timeline(page).getByText(text)).toBeVisible();
	await expect(page.locator('.msg.pending'), `"${text}" has left`).toHaveCount(0, { timeout: 15_000 });
	await expect(page.getByText('Message not sent.')).toHaveCount(0);
	await expect(composer(page)).toHaveValue('');
}

/** What was written before the move: there, but not readable. */
async function unreadable(page: Page, text: string) {
	await expect.soft(timeline(page).getByText('Waiting for the keys to read this message...').first()).toBeVisible({ timeout: 60_000 });
	await expect.soft(timeline(page).getByText(text)).toHaveCount(0);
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
	const ownInvite = await create(old.page, 'Own place');
	const friend = await device(browser, 'tyra');
	await join(friend.page, ownInvite, 'Own place');
	const owner = await device(browser, 'liv');
	const invite = await create(owner.page, 'Role place');

	await join(old.page, invite, 'Role place');
	// One with nobody else in it.
	await create(old.page, 'Solo place');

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
	await owner.page.keyboard.press('Escape');

	// Something is said in both before the move.
	await open(friend.page, 'Own place');
	await open(old.page, 'Own place');
	await writes(old.page, 'own, before the move');
	await reads(friend.page, 'own, before the move');
	await open(owner.page, 'Role place');
	await open(old.page, 'Role place');
	await writes(owner.page, 'role, before the move');
	await reads(old.page, 'role, before the move');
	// Nobody of Own place stays online.
	await friend.page.close();

	const next = await device(browser, 'tove');
	next.page.on('console', (m) => /mls|certificate|not up to date|join/i.test(m.text()) && console.log(`[tove ${m.type()}] ${m.text().slice(0, 250)}`));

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
	await old.page.close();

	// The new account finishes it, by the link.
	await next.page.goto(link);
	const finish = next.page.getByRole('dialog', { name: 'Finish a move' });
	await finish.getByRole('button', { name: 'Confirm the move' }).click();
	await expect(finish.getByText('3 communities came along')).toBeVisible({ timeout: 90_000 });
	await expect(finish.getByRole('button', { name: 'Try again' })).toHaveCount(0);
	await finish.getByRole('button', { name: 'Done' }).click();
	await next.page.getByRole('link', { name: 'Back to chat' }).click();

	// All are there, without a reload.
	await expect(listed(next.page, 'Own place')).toBeVisible();
	await expect(listed(next.page, 'Solo place')).toBeVisible();
	await listed(next.page, 'Role place').click();
	await (await member(next.page, 'tove Test')).click();
	await expect(next.page.getByRole('list', { name: 'Roles' }).getByText('Helpers')).toBeVisible();
	await next.page.keyboard.press('Escape');
	await listed(next.page, 'Own place').click();
	await fromCommunityMenu(next.page, 'Leave community');
	await expect(next.page.getByRole('heading', { name: 'You cannot leave Own place' }).or(next.page.getByText('You cannot leave Own place')).first()).toBeVisible();
	await next.page.keyboard.press('Escape');

	// Alone in Own place, whose other member's app was closed a moment ago.
	await open(next.page, 'Own place');
	await unreadable(next.page, 'own, before the move');
	await writesAlone(next.page, 'own, alone after the move');
	await open(next.page, 'Solo place');
	await writesAlone(next.page, 'solo, after the move');
	const back = await friend.context.newPage();
	await back.goto(`${origin('a')}/`);
	await open(back, 'Own place');
	await open(next.page, 'Own place');
	await reads(back, 'own, before the move');
	await reads(back, 'own, alone after the move');
	await writes(back, 'own, an answer');
	await reads(next.page, 'own, an answer');
	console.log(`own place, before the move, readable once she was back: ${await timeline(next.page).getByText('own, before the move').count()}`);

	// With the other member online, on the other server's community.
	await open(next.page, 'Role place');
	// Readable here: the member who is online shares the earlier keys with the new device.
	await reads(next.page, 'role, before the move');
	await writes(next.page, 'role, from the new account');
	await reads(owner.page, 'role, from the new account');
	await writes(owner.page, 'role, an answer');
	await reads(next.page, 'role, an answer');

	// The old account has none of them, also after a reload.
	const again = await old.context.newPage();
	await again.goto(`${origin('a')}/`);
	old.page = again;
	for (let i = 0; i < 2; i++) {
		await old.page.reload();
		await expect(old.page.getByRole('heading', { name: 'Direct messages', level: 2 }).or(rail(old.page)).first()).toBeVisible();
		// The list is read from each server: give a late answer the time to show.
		await old.page.waitForTimeout(5_000);
		for (const name of ['Own place', 'Role place', 'Solo place']) await expect(listed(old.page, name)).toHaveCount(0);
	}
});
