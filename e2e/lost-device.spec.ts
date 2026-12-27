// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A lost device: one of two reports the other lost, confirms, makes a new recovery code; the lost
// one says who signed it out; an older message is still read with the new code.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { PAUL, device, idpPasskey, maybeStepUp, send, timeline } from './helpers';

const home = (page: Page) => page.getByRole('heading', { name: 'Direct messages', level: 2 });

async function withCode(page: Page, code: string) {
	await expect(page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible();
	await page.getByLabel('Recovery code').fill(code);
	await page.getByRole('button', { name: 'Use recovery code' }).click();
	await expect(home(page)).toBeVisible();
}

/** Holds the key backup's requests back, so that keys can be pressed while a code is being made. */
async function slowBackup(page: Page) {
	await page.route(/\/vault/, async (route) => {
		await new Promise((r) => setTimeout(r, 1500));
		await route.continue();
	});
}

/** Escape twice (a browser lets the second one through) and a click outside, while the code is
 * being made and while it is shown: the dialog stays, with the code. Returns the code. */
async function makeCodeAgainstKeys(page: Page, title: string, make: () => Promise<void>) {
	await slowBackup(page);
	const dialog = page.getByRole('dialog', { name: title });
	const poke = async () => {
		await page.keyboard.press('Escape');
		await page.keyboard.press('Escape');
		await page.mouse.click(5, 5);
	};
	await make();
	await expect(dialog).toBeVisible();
	await expect(dialog.getByTestId('recovery-code')).toBeHidden();
	await poke();
	await expect(dialog).toBeVisible();
	await expect(dialog.getByTestId('recovery-code')).toBeVisible({ timeout: 60_000 });
	await poke();
	await expect(dialog.getByTestId('recovery-code')).toBeVisible();
	const code = (await dialog.getByTestId('recovery-code').innerText()).trim();
	await dialog.getByRole('button', { name: 'I saved it' }).click();
	await expect(dialog).toBeHidden();
	await page.unrouteAll({ behavior: 'wait' });
	return code;
}

test('a device reported lost is signed out, and the backup gets a new recovery code', async ({ browser }) => {
	const a1 = await device(browser, PAUL);
	await expect(home(a1.page)).toBeVisible();
	await a1.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a1.page.getByLabel('Community name').fill('Lost');
	await a1.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a1.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channelUrl = a1.page.url();
	await send(a1.page, 'written before the loss');
	await expect(timeline(a1.page).locator('.msg.pending')).toHaveCount(0);
	const passkeys = await idpPasskey(a1.context);

	await a1.page.goto('/settings');
	await a1.page.getByRole('button', { name: 'Security', exact: true }).click();
	const oldCode = await makeCodeAgainstKeys(a1.page, 'Your recovery code', () =>
		a1.page.getByRole('button', { name: 'Create a recovery code' }).click()
	);

	const a2 = await device(browser, PAUL);
	await withCode(a2.page, oldCode);

	// The first device reports the second one lost.
	await a1.page.getByRole('button', { name: 'Sessions' }).click();
	await a1.page.getByRole('button', { name: /^Sign out (?!all)/ }).click();
	const ask = a1.page.getByRole('dialog', { name: /^Sign out / });
	await expect(ask.getByText('Do you still have this device?')).toBeVisible();
	const result = a1.page.getByRole('dialog', { name: 'Signed out' });
	await maybeStepUp(
		a1.page,
		passkeys,
		() => ask.getByRole('button', { name: 'It is lost, stolen or not mine' }).click(),
		() => expect(result).toBeVisible({ timeout: 60_000 })
	);
	await expect(result.getByText('1 device is signed out.')).toBeVisible();

	// The lost one says so, and who did it once that has arrived.
	await expect(a2.page.getByRole('heading', { name: 'You are signed out' })).toBeVisible({ timeout: 60_000 });
	await expect(a2.page.getByText(/This device was signed out by .+ on .+\. If that wasn't you, sign in again and choose "Continue without old messages"\./)).toBeVisible({
		timeout: 60_000
	});

	await result.getByRole('button', { name: 'Continue' }).click();
	const backup = a1.page.getByRole('dialog', { name: 'Your backup needs a new recovery code' });
	const newCode = await makeCodeAgainstKeys(a1.page, 'Your backup needs a new recovery code', () =>
		backup.getByRole('button', { name: 'New recovery code' }).click()
	);
	expect(newCode).not.toBe(oldCode);
	await a1.page.getByRole('button', { name: 'Security', exact: true }).click();
	await expect(a1.page.getByRole('heading', { name: 'Older backups' })).toBeVisible();

	// A new browser with the new code reads what was written before the loss.
	const a3 = await device(browser, PAUL);
	await withCode(a3.page, newCode);
	await a3.page.goto(channelUrl);
	await expect(timeline(a3.page).getByText('written before the loss')).toBeVisible({ timeout: 60_000 });
});
