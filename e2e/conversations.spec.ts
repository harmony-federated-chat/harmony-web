// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Conversations (UX 4a) on the real stack: what the header of a conversation between two and of
// a group shows, and that a conversation beside a channel stands there or in the middle, never both.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { composer, device, person, send, timeline } from './helpers';

const beside = (page: Page) => page.locator('[data-extra]');
const members = (page: Page) => page.getByRole('complementary', { name: 'Members' });

test('a conversation stands in one place, and shows what fits it', async ({ browser }) => {
	test.setTimeout(240_000);
	for (const name of ['hal', 'ines']) {
		const other = await device(browser, person(name).id);
		await expect(other.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	}
	const { page } = await device(browser, person('gwen').id);
	await page.getByRole('button', { name: 'Write to somebody' }).first().click();
	const dialog = page.getByRole('dialog', { name: 'Write to somebody' });
	await dialog.getByLabel('Address').fill('hal@localhost');
	await dialog.getByLabel('Address').press('Enter');
	await expect(page).toHaveURL(/\/channels\/@me\/draft/);
	await send(page, 'hello hal');
	await expect(timeline(page).getByText('hello hal')).toBeVisible();
	await expect(page).toHaveURL(/\/channels\/@me\/(?!draft)[^/]+$/);
	const dm = page.url();

	// U24: two people need no member list; no persona, nothing to show as; receipts are in the menu.
	await expect(page.getByRole('heading', { name: 'hal Test', level: 1 })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Members' })).toHaveCount(0);
	await expect(members(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Show as/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Read receipts/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'Conversation menu' }).click();
	await page.getByRole('menuitemcheckbox', { name: 'Read receipts: on' }).click();
	await expect(page.getByRole('menuitemcheckbox', { name: 'Read receipts: off (this chat)' })).toHaveAttribute('aria-checked', 'false');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toHaveCount(0);

	// A group has a member list.
	await page.getByRole('button', { name: 'Write to somebody' }).first().click();
	await dialog.getByRole('list', { name: 'People you know' }).getByRole('button', { name: /hal/ }).click();
	await dialog.getByLabel('Address').fill('ines@localhost');
	await dialog.getByLabel('Group name (optional)').fill('Trio');
	await dialog.getByRole('button', { name: 'Start group' }).click();
	await expect(page.getByRole('heading', { name: 'Trio', level: 1 })).toBeVisible();
	await expect(members(page).getByRole('button', { name: /^hal Test, / })).toBeVisible();
	await expect(members(page).getByRole('button', { name: /^ines Test, / })).toBeVisible();

	// U23: beside a channel, with a reply, a draft and a file.
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill('Beside');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channel = page.url();
	const openBeside = async () => {
		await page.getByRole('button', { name: /^Add a / }).click();
		await page.getByRole('menuitem', { name: 'hal Test' }).click();
		await expect(beside(page).getByText('hello hal')).toBeVisible();
	};
	await openBeside();
	await beside(page).getByRole('article').filter({ hasText: 'hello hal' }).hover();
	await beside(page).getByRole('button', { name: 'Reply' }).click();
	await composer(beside(page)).fill('not sent yet');
	await beside(page).locator('input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') });
	await expect(beside(page).getByText('notes.txt')).toBeVisible();

	// Opened in the middle from the list of conversations: it is no longer beside.
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('link', { name: /^Direct messages/ }).click();
	await page.getByRole('group', { name: 'Direct messages' }).getByRole('link', { name: /^hal Test/ }).click();
	await expect(page).toHaveURL(dm);
	await expect(page.getByText('Replying to')).toBeVisible();
	await expect(beside(page)).toHaveCount(0);
	await expect(composer(page)).toHaveValue('not sent yet');
	await expect(page.getByRole('list', { name: 'Attachments to send' })).toContainText('notes.txt');
	await page.goto(channel);
	await expect(beside(page)).toHaveCount(0);

	// The button says what it does.
	await openBeside();
	await expect(page.getByRole('button', { name: /Make main/ })).toHaveCount(0);

	// As narrow as it can be dragged: the title still shows, and so do all buttons over a message.
	const laneBox = page.locator('section:has(> .grip):has([data-extra])');
	const grip = (await laneBox.locator('.grip').boundingBox())!;
	await page.mouse.move(grip.x + 2, grip.y + 200);
	await page.mouse.down();
	await page.mouse.move(grip.x + 500, grip.y + 200, { steps: 5 });
	await page.mouse.up();
	const lane = (await laneBox.boundingBox())!;
	expect(lane.width).toBeLessThan(260);
	expect((await laneBox.locator('header .title').boundingBox())!.width).toBeGreaterThan(60);
	await beside(page).getByRole('article').filter({ hasText: 'hello hal' }).hover();
	for (const b of await beside(page).getByRole('article').filter({ hasText: 'hello hal' }).getByRole('toolbar').getByRole('button').all())
		expect((await b.boundingBox())!.x).toBeGreaterThanOrEqual(lane.x);
	await page.getByRole('button', { name: 'Open as main chat' }).click();
	await expect(page).toHaveURL(dm);
	await expect(page.getByRole('heading', { name: 'hal Test', level: 1 })).toBeVisible();

	// A half-finished edit comes along, as the draft does: by the button, and by the list.
	const editField = page.getByRole('textbox', { name: 'Edit message' });
	const editBeside = async () => {
		await openBeside();
		await beside(page).getByRole('article').filter({ hasText: 'hello hal' }).hover();
		await beside(page).getByRole('button', { name: 'Edit message' }).click();
		await editField.fill('hello hal, half');
	};
	await page.goto(channel);
	await editBeside();
	await page.getByRole('button', { name: 'Open as main chat' }).click();
	await expect(page).toHaveURL(dm);
	await expect(editField).toHaveValue('hello hal, half');
	await editField.press('Escape');
	await expect(editField).toHaveCount(0);
	await page.goto(channel);
	await editBeside();
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('link', { name: /^Direct messages/ }).click();
	await page.getByRole('group', { name: 'Direct messages' }).getByRole('link', { name: /^hal Test/ }).click();
	await expect(page).toHaveURL(dm);
	await expect(editField).toHaveValue('hello hal, half');
});
