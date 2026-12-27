// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Dragging voice channels into order, on the mock backend. A desktop window with a mouse (a
// phone has no HTML5 drag), so it runs in one project only.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';

test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

const channels = (page: Page) => page.getByRole('group', { name: 'Channels' });
const voice = (page: Page) => channels(page).getByRole('button', { name: /^Join voice channel/ });

async function makeVoice(page: Page, name: string) {
	await page.locator('.community-name').click();
	await page.getByRole('menuitem', { name: 'Create a channel' }).click();
	const dialog = page.getByRole('dialog', { name: 'New channel' });
	await dialog.getByRole('button', { name: 'Voice', exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(channels(page).getByRole('button', { name: `Join voice channel ${name}` })).toBeVisible();
}

test('voice channels are dragged into order among themselves', async ({ page }, info) => {
	test.skip(info.project.name !== 'pixel', 'one desktop window is enough');
	await page.goto('/channels/@me');
	await page.getByRole('navigation', { name: 'Communities' }).locator('.slot button.item').first().click();
	await makeVoice(page, 'one');
	await makeVoice(page, 'two');
	await expect(voice(page)).toHaveText(['one', 'two']);
	const row = (name: string) => channels(page).getByRole('button', { name: `Join voice channel ${name}` });
	await row('two').dragTo(row('one'), { targetPosition: { x: 40, y: 3 } });
	await expect(voice(page)).toHaveText(['two', 'one']);
	// A text channel does not go into the voice list, nor a voice channel out of it.
	const text = channels(page).getByRole('link').first();
	const names = await channels(page).getByRole('link').allInnerTexts();
	await text.dragTo(row('one'));
	await row('one').dragTo(text);
	await expect(voice(page)).toHaveText(['two', 'one']);
	expect(await channels(page).getByRole('link').allInnerTexts()).toEqual(names);
	// A press without a drag still opens the voice channel.
	await row('one').click();
	await expect(page).toHaveURL(/\/channels\/[^/]+\/ch-[^/]*one/);
	// Not a <button>: Firefox may not start the row's drag from one. It still works as one.
	expect(await row('one').evaluate((el) => el.tagName)).not.toBe('BUTTON');
	for (const [name, key] of [['two', 'Enter'], ['one', 'Space']]) {
		await row(name).press(key);
		await expect(page).toHaveURL(new RegExp(`/channels/[^/]+/ch-[^/]*${name}`));
	}
	const menu = page.getByRole('menu', { name: 'Voice channel two' });
	await row('two').click({ button: 'right' });
	await expect(menu).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(menu).toBeHidden();
	await channels(page).getByRole('button', { name: 'Menu of two' }).click();
	await expect(menu).toBeVisible();
});
