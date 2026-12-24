// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A personal (DM) invite link of another server (V1m): ada (server a) makes a link; berit, signed in
// at b, pastes it into "Join with an invite" and starts the chat with ada on a, not on b.
import { expect } from '@playwright/test';
import { test } from '../e2e/csp';
import { device, origin } from './helpers';

test('a personal invite link of another server starts the chat with its maker', async ({ browser }) => {
	test.setTimeout(180_000);
	const ada = await device(browser, 'ada');
	await ada.page.goto(`${origin('a')}/settings`);
	await ada.page.getByRole('button', { name: 'Invite to DM' }).click();
	const links = ada.page.getByRole('dialog', { name: 'Invite to DM' });
	await links.getByRole('button', { name: 'New link' }).click();
	const personal = (await links.locator('code.link').first().innerText()).trim();
	expect(personal.startsWith(`${origin('a')}/invite/`)).toBe(true);
	await ada.page.keyboard.press('Escape');

	const berit = await device(browser, 'berit');
	await berit.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Join with an invite' }).click();
	await berit.page.getByLabel('Invite link or code').fill(personal);
	await berit.page.getByRole('button', { name: 'Continue' }).click();
	await expect(berit.page.getByText('invites you to chat')).toBeVisible();
	await berit.page.getByRole('button', { name: 'Start the chat' }).click();
	await expect(berit.page).toHaveURL(/\/channels\/@me\/(?!draft)[^/]+$/);
	const box = berit.page.getByRole('textbox', { name: /^Message/ });
	await box.fill('hello from b via your link');
	await box.press('Enter');
	await expect(berit.page.getByRole('log').getByText('hello from b via your link')).toBeVisible();

	await ada.page.goto(`${origin('a')}/channels/@me`);
	await ada.page.getByRole('link', { name: /^berit/ }).click();
	await expect(ada.page.getByRole('log').getByText('hello from b via your link')).toBeVisible({ timeout: 30_000 });
});
