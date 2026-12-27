// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Signed profiles (harmony-chat §2.11.7) with two devices: the bio set on one that is then signed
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
	await l.goto('/settings');
	await l.getByRole('button', { name: 'Edit bio' }).click();
	await l.getByLabel('Your bio').fill('Set on the laptop');
	await l.locator('.card', { has: l.getByLabel('Your bio') }).getByRole('button', { name: 'Save', exact: true }).click();
	await expect(l.getByText('Bio saved.')).toBeVisible();
	await l.close();

	const p = phone.page;
	await p.goto('/settings');
	await expect(p.getByTestId('own-profile').getByText('Set on the laptop')).toBeVisible();
	await p.getByRole('button', { name: 'Sessions' }).click();
	await p.getByRole('button', { name: /^Sign out (?!all)/ }).click();
	const ask = p.getByRole('dialog', { name: /^Sign out / });
	await ask.getByRole('button', { name: 'Yes, just sign it out' }).click();
	await expect(ask).toBeHidden();

	await p.goto('/channels/@me');
	const question = p.getByRole('region', { name: 'Your profile' });
	await expect(question).toBeVisible({ timeout: 90_000 });
	await question.getByRole('button', { name: 'Check' }).click();
	const dialog = p.getByRole('dialog', { name: 'Is this still your profile?' });
	await expect(dialog.getByText('Set on the laptop')).toBeVisible();
	await p.screenshot({ path: 'test-results/profile-question.png' });
	await dialog.getByRole('button', { name: 'Yes, keep it' }).click();
	await expect(dialog).toBeHidden({ timeout: 30_000 });
	await expect(question).toHaveCount(0);

	// Signed now: not asked again after a new start.
	await p.goto('/settings');
	await expect(p.getByTestId('own-profile').getByText('Set on the laptop')).toBeVisible();
	await p.waitForTimeout(3000);
	await expect(question).toHaveCount(0);
});
