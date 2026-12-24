// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The ways out: blocking and unblocking from the profile, leaving a community, being kicked from
// the community on the screen, and the question before logging out on the only device.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { device, person, send, timeline } from './helpers';

const home = (page: Page) => page.getByRole('heading', { name: 'Direct messages', level: 2 });
const rail = (page: Page) => page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: /^Out($|,)/ });

async function join(page: Page, invite: string, channel: string) {
	await page.goto(invite);
	await page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(page).toHaveURL(channel);
}

test('block, unblock, leave, kicked and log out', async ({ browser }) => {
	const [ulla, rolf] = [person('ulla'), person('rolf')];
	const a = (await device(browser, ulla.id)).page;
	await expect(home(a)).toBeVisible();
	await a.getByRole('button', { name: 'Create a community' }).click();
	await a.getByLabel('Community name').fill('Out');
	await a.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channel = a.url();
	await a.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a.getByLabel('Invite link').inputValue();
	await a.keyboard.press('Escape');

	const b = (await device(browser, rolf.id)).page;
	await expect(home(b)).toBeVisible();
	await join(b, invite, channel);
	await send(a, 'welcome');
	await expect(timeline(b).getByText('welcome')).toBeVisible();

	// Block from the profile, by keyboard at the question; unblock in the same place.
	const members = b.getByRole('complementary', { name: 'Members' });
	await members.getByRole('button', { name: new RegExp(`^${ulla.name}, .*open profile`) }).click();
	await b.getByRole('button', { name: 'Block', exact: true }).click();
	const ask = b.getByRole('dialog', { name: `Block ${ulla.name}?` });
	await ask.getByRole('button', { name: 'Block', exact: true }).press('Enter');
	await expect(ask).toBeHidden();
	await expect(b.getByRole('button', { name: 'Unblock', exact: true })).toBeVisible();
	await b.getByRole('button', { name: 'Unblock', exact: true }).click();
	await expect(b.getByRole('button', { name: 'Block', exact: true })).toBeVisible();
	await b.getByRole('button', { name: 'Block', exact: true }).click();
	await ask.getByRole('button', { name: 'Block', exact: true }).click();
	await expect(b.getByRole('button', { name: 'Unblock', exact: true })).toBeVisible();
	await b.keyboard.press('Escape');

	// The list in the settings, under "Who can message me".
	await b.goto('/settings');
	await b.getByRole('button', { name: 'Who can message me' }).click();
	const privacy = b.getByRole('dialog', { name: 'Who can message me' });
	await privacy.getByRole('button', { name: `Unblock ${ulla.name}` }).click();
	await expect(privacy.getByText('You have not blocked anybody.')).toBeVisible();
	await privacy.getByRole('button', { name: 'Done' }).click();

	// The only device and no key backup: logging out asks first.
	await b.getByRole('button', { name: 'Log out' }).click();
	const lose = b.getByRole('dialog', { name: 'You will lose your messages' });
	await expect(lose.getByRole('button', { name: 'Make a recovery code' })).toBeVisible();
	await lose.getByRole('button', { name: 'Cancel' }).click();
	await expect(lose).toBeHidden();

	// The owner cannot leave.
	await rail(a).click({ button: 'right' });
	await a.getByRole('menuitem', { name: 'Leave community' }).click();
	await expect(a.getByRole('dialog', { name: 'You cannot leave Out' })).toBeVisible();
	await a.keyboard.press('Escape');

	// Leave from the menu of the icon.
	await b.goto(channel);
	await rail(b).click({ button: 'right' });
	await b.getByRole('menuitem', { name: 'Leave community' }).click();
	await b.getByRole('dialog', { name: 'Leave Out?' }).getByRole('button', { name: 'Leave community' }).click();
	await expect(b).toHaveURL(/\/channels\/@me$/);
	await expect(rail(b)).toHaveCount(0);
	await expect(b.getByRole('alert')).toHaveCount(0);

	// Back in, then kicked while looking at it.
	await join(b, invite, channel);
	const roster = a.getByRole('complementary', { name: 'Members' });
	await roster.getByRole('button', { name: new RegExp(`^${rolf.name}, .*open profile`) }).click({ button: 'right' });
	await a.getByRole('menuitem', { name: 'Kick' }).click();
	await a.getByRole('dialog', { name: `Kick ${rolf.name}?` }).getByRole('button', { name: 'Kick', exact: true }).click();
	await expect(b).toHaveURL(/\/channels\/@me$/);
	await expect(b.getByRole('alert').getByText('You were removed from Out')).toBeVisible();
	await expect(rail(b)).toHaveCount(0);
});
