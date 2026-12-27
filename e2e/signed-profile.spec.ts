// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Signed profiles (harmony-chat §2.11.7) with two devices: the name set on one that is then signed
// out is asked about on the other, and signed there after the answer.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { device, idpPasskey, maybeStepUp, person } from './helpers';

const home = (page: Page) => page.getByRole('heading', { name: 'Direct messages', level: 2 });

test('what a signed-out device set is asked about on the other one', async ({ browser }) => {
	const user = person('sigrid').id;
	const phone = await device(browser, user);
	await expect(home(phone.page)).toBeVisible();
	// All of the profile is on this page: it gets signed.
	await phone.page.goto('/settings');
	await expect(phone.page.getByTestId('own-profile')).toBeVisible();

	const laptop = await device(browser, user);
	const notice = phone.page.getByRole('region', { name: 'New sign-ins' });
	await phone.page.goto('/channels/@me');
	const passkeys = await idpPasskey(phone.context);
	await expect(async () => {
		await notice.getByRole('button', { name: 'Approve', exact: true }).click({ timeout: 1000 });
		await expect(notice.getByLabel('Comparison code')).toBeVisible({ timeout: 5000 });
	}).toPass({ timeout: 30_000 });
	await maybeStepUp(
		phone.page,
		passkeys,
		() => notice.getByRole('button', { name: 'It matches, approve' }).click(),
		() => expect(home(laptop.page)).toBeVisible({ timeout: 60_000 })
	);

	const l = laptop.page;
	const laptopKeys = await idpPasskey(laptop.context);
	await l.goto('/settings');
	await l.getByRole('textbox', { name: 'Display name' }).fill('Set On Laptop');
	await maybeStepUp(
		l,
		laptopKeys,
		() => l.locator('.account').getByRole('button', { name: 'Save', exact: true }).click(),
		() => expect(l.getByText('Saved.', { exact: true })).toBeVisible({ timeout: 30_000 })
	);
	// The signed name is stored once the field is no longer a draft.
	await expect(l.getByRole('button', { name: 'My profile' })).toBeVisible();
	await l.waitForTimeout(3000);
	await l.close();

	const p = phone.page;
	await p.goto('/settings');
	await expect(p.getByRole('textbox', { name: 'Display name' })).toHaveValue('Set On Laptop', { timeout: 30_000 });
	await p.getByRole('button', { name: 'Sessions' }).click();
	await p.getByRole('button', { name: /^Sign out (?!all)/ }).click();
	const ask = p.getByRole('dialog', { name: /^Sign out / });
	await ask.getByRole('button', { name: 'Yes, just sign it out' }).click();
	await expect(ask).toBeHidden();

	await p.goto('/channels/@me');
	const question = p.getByRole('region', { name: 'Your profile' });
	await expect(question).toBeVisible({ timeout: 90_000 });
	// Another change from here is no answer to the question about the name.
	await p.goto('/settings');
	await p.getByRole('button', { name: 'Edit bio' }).click();
	await p.getByRole('textbox', { name: 'Your bio' }).fill('From the phone');
	await p.locator('#bio').locator('xpath=ancestor::div[.//button][1]').getByRole('button', { name: 'Save', exact: true }).click();
	await expect(p.getByText('Bio saved.')).toBeVisible({ timeout: 30_000 });
	await p.goto('/channels/@me');
	await expect(question).toBeVisible({ timeout: 30_000 });
	await question.getByRole('button', { name: 'Check' }).click();
	const dialog = p.getByRole('dialog', { name: 'Is this still your profile?' });
	await expect(dialog.getByText('Set On Laptop', { exact: true })).toBeVisible();
	await p.screenshot({ path: 'test-results/profile-question.png' });
	await dialog.getByRole('button', { name: 'Yes, keep it' }).click();
	await expect(dialog).toBeHidden({ timeout: 30_000 });
	await expect(question).toHaveCount(0);

	// Signed now: not asked again after a new start.
	await p.goto('/settings');
	await expect(p.getByRole('textbox', { name: 'Display name' })).toHaveValue('Set On Laptop', { timeout: 30_000 });
	await p.waitForTimeout(3000);
	await expect(question).toHaveCount(0);
});
