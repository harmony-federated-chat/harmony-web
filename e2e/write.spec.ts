// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The first screen of an empty account and "Write to somebody" (UX 2a: U16, U19, U14).
import { expect } from '@playwright/test';
import { test } from './csp';
import { composer, device, person, send, timeline } from './helpers';

test('an empty account says what to do, and writes to one person and to a group by address', async ({ browser }) => {
	test.setTimeout(180_000);
	// Those written to have signed in once (their account can receive messages).
	const others = [];
	for (const name of ['emil', 'frida']) {
		const other = await device(browser, person(name).id);
		await expect(other.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
		others.push(other.page);
	}
	const [emil] = others;
	const { page } = await device(browser, person('dora').id);
	const ways = page.locator('.ways');
	await expect(ways.getByRole('button', { name: 'Join with an invite' })).toBeVisible();
	await expect(ways.getByRole('button', { name: 'Create a community' })).toBeVisible();

	// The buttons open the same dialogs as the ones beside the list, also on a phone.
	await page.setViewportSize({ width: 390, height: 800 });
	// Also after the Messages tab, whose drawer has no community rail.
	await page.getByRole('button', { name: 'Messages', exact: true }).click();
	await expect(page.getByText('No conversations yet')).toBeVisible();
	await page.keyboard.press('Escape');
	await ways.getByRole('button', { name: 'Join with an invite' }).click();
	await expect(page.getByRole('dialog', { name: 'Join with an invite' }).getByLabel('Invite link or code')).toBeVisible();
	await page.keyboard.press('Escape');

	await ways.getByRole('button', { name: 'Write to somebody' }).click();
	const dialog = page.getByRole('dialog', { name: 'Write to somebody' });
	const address = dialog.getByLabel('Address');
	await expect(address).toBeFocused();
	await address.fill('nobody@localhost');
	await address.press('Enter');
	// The server answers for any name: that there is nobody to reach shows when it is looked for.
	await expect(dialog.getByRole('alert')).toHaveText('nobody@localhost cannot receive messages yet. They have to sign in to Harmony once.');
	await address.fill('emil@nowhere.invalid');
	await address.press('Enter');
	await expect(dialog.getByRole('alert')).toContainText('Could not reach nowhere.invalid');
	await address.fill('emil@localhost');
	await address.press('Enter');
	await expect(page).toHaveURL(/\/channels\/@me\/draft/);
	await page.setViewportSize({ width: 1280, height: 720 });
	await send(page, 'hello emil');
	await expect(timeline(page).getByText('hello emil')).toBeVisible();

	// U14: both know that it waits, until it is accepted.
	const asked = page.getByText('emil Test sees this as a request until they accept');
	await expect(asked).toBeVisible();
	const messages = emil.getByRole('link', { name: 'Direct messages, a message request waits' });
	await expect(messages).toBeVisible({ timeout: 30_000 });
	await emil.setViewportSize({ width: 390, height: 800 });
	await expect(emil.getByRole('button', { name: 'Messages, a message request waits' })).toBeVisible();
	await emil.getByRole('button', { name: 'Messages, a message request waits' }).click();
	await emil.getByRole('button', { name: /^Message requests/ }).click();
	await emil.getByRole('button', { name: 'Accept' }).click();
	await expect(asked).toHaveCount(0, { timeout: 30_000 });
	await expect(emil.getByRole('button', { name: 'Messages', exact: true })).toBeVisible();

	// Ctrl+K with an address offers to write to it.
	await page.keyboard.press('Control+k');
	const search = page.getByRole('dialog', { name: 'Jump to a channel or conversation' });
	await search.getByRole('textbox').fill('frida@localhost');
	await expect(search.getByRole('option', { name: 'Write to frida@localhost' })).toBeVisible();
	await search.getByRole('textbox').press('Enter');
	await expect(dialog.getByLabel('Address')).toHaveValue('frida@localhost');
	await page.keyboard.press('Escape');

	// Several people: a group, with a name, from the list of conversations.
	await page.getByRole('button', { name: 'Write to somebody' }).first().click();
	await dialog.getByRole('list', { name: 'People you know' }).getByRole('button', { name: /emil/ }).click();
	// The keyboard stays in the address field, and the choice is said.
	await expect(address).toBeFocused();
	await expect(dialog.getByRole('status')).toContainText('added');
	await address.fill('frida@localhost');
	await dialog.getByLabel('Group name (optional)').fill('Lunch');
	await dialog.getByRole('button', { name: 'Start group' }).click();
	await expect(page.getByRole('heading', { name: 'Lunch', level: 1 })).toBeVisible();
	await expect(composer(page)).toBeVisible();
});
