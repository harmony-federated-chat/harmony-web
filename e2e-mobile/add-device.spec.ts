// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// "Add a device" and its other end on the sign-in page, one step at a time, on the mock backend.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

async function shot(page: Page, info: { project: { name: string } }, name: string) {
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
}

async function fits(page: Page) {
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
	const dialog = page.getByRole('dialog');
	if (await dialog.count()) expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
}

async function signsIn(page: Page, approved: boolean) {
	await page.evaluate((approved) => {
		(window as unknown as { __app: { backend: { mockNewSignIn(s: string, a: boolean): void } } }).__app.backend.mockNewSignIn('new', approved);
	}, approved);
}

test('add a phone: two presses to the QR code, and on by itself when it is in', async ({ page }, info) => {
	await page.goto('/settings');
	const add = page.getByRole('button', { name: 'Add a device' });
	await add.scrollIntoViewIfNeeded();
	await expect(page.getByText('QR code', { exact: false })).toHaveCount(0);
	await shot(page, info, 'add-0-card');
	await add.click();
	const dialog = page.getByRole('dialog', { name: 'Add a device' });
	await expect(dialog.getByRole('heading', { name: 'What do you want to add?' })).toBeFocused();
	await expect(dialog.getByText('Step 1 of 3')).toBeVisible();
	await fits(page);
	await shot(page, info, 'add-1-choose');
	await dialog.getByRole('button', { name: 'Phone' }).click();
	await expect(dialog.getByRole('heading', { name: "Scan this with your phone's camera" })).toBeFocused();
	await expect(dialog.getByRole('img', { name: 'QR code for the new device' })).toBeVisible();
	await expect(dialog.getByText('Only for you: anyone who sees this can sign in as you.')).toBeVisible();
	await fits(page);
	await shot(page, info, 'add-2-phone');
	await signsIn(page, true);
	await expect(dialog.getByRole('heading', { name: 'Done, your new device is signed in' })).toBeFocused();
	await shot(page, info, 'add-3-done');
	await dialog.getByRole('button', { name: 'Close' }).last().click();
	await expect(dialog).toBeHidden();
});

test('add a computer: instruction, code, comparison; Back and Escape leave no code', async ({ page }, info) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Add a device' }).click();
	const dialog = page.getByRole('dialog', { name: 'Add a device' });
	await dialog.getByRole('button', { name: 'Computer' }).press('Enter');
	await expect(dialog.getByRole('heading', { name: 'Open Harmony on the computer' })).toBeFocused();
	await expect(dialog.getByTestId('device-code')).toHaveCount(0);
	await shot(page, info, 'add-4-computer');
	await dialog.getByRole('button', { name: 'Next' }).click();
	await expect(dialog.getByTestId('device-code')).toHaveText('MOCK1');
	await expect(dialog.getByText(/^Server: \S+\.\S+$/)).toBeVisible();
	await fits(page);
	await shot(page, info, 'add-5-code');
	await dialog.getByRole('button', { name: 'Back' }).click();
	await dialog.getByRole('button', { name: 'Next' }).click();
	await expect(dialog.getByTestId('device-code')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await page.getByRole('button', { name: 'Add a device' }).click();
	await expect(dialog.getByRole('heading', { name: 'What do you want to add?' })).toBeVisible();
	await dialog.getByRole('button', { name: 'Computer' }).click();
	await dialog.getByRole('button', { name: 'Next' }).click();
	await expect(dialog.getByTestId('device-code')).toBeVisible();
	await signsIn(page, false);
	await expect(dialog.getByRole('heading', { name: 'Approve the new device' })).toBeFocused();
	await shot(page, info, 'add-6-approve');
	await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
	await expect(dialog.getByLabel('Comparison code')).toHaveText('123 456');
	await fits(page);
	await shot(page, info, 'add-7-compare');
	await dialog.getByRole('button', { name: 'It matches, approve' }).click();
	await expect(dialog.getByRole('heading', { name: 'Done, your new device is signed in' })).toBeVisible();
});

test('the sign-in page: one field, then what is left to do', async ({ page }, info) => {
	// The mock starts signed in; signing out leads to the sign-in page.
	await page.goto('/settings');
	await expect(page.getByRole('button', { name: 'Add a device' })).toBeAttached();
	await page.evaluate(() => (window as unknown as { __app: { logout(): Promise<unknown> } }).__app.logout());
	await expect(page).toHaveURL(/\/login/);
	await page.getByRole('button', { name: 'Enter a code from my other device' }).click();
	await expect(page.getByRole('textbox', { name: 'Code or link' })).toBeFocused();
	await fits(page);
	await shot(page, info, 'enter-1');
	await page.getByRole('textbox', { name: 'Code or link' }).fill('abcd-efgh');
	await page.getByRole('button', { name: 'Open', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Finish in the new tab' })).toBeFocused();
	await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
	await shot(page, info, 'enter-2');
	await page.getByRole('button', { name: 'Back' }).click();
	await page.getByRole('button', { name: 'Back' }).click();
	await expect(page.getByRole('button', { name: 'Show a code to approve on my other device' })).toBeVisible();
});
