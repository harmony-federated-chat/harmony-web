// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The last step of "Move my account", the link it gives to "Finish a move" and what that says
// about the communities, on the mock backend.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

async function shot(page: Page, info: { project: { name: string } }, name: string) {
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
}

const link = (as: string) => `/settings?finish-move=${encodeURIComponent('you@old.example')}&as=${encodeURIComponent(as)}`;

/** The mock's own address, as the dialog of a link for another account says it. */
const WRONG = /^You are signed in as (\S+)\. Sign in as other@new\.example to finish the move\.$/;

test('what is left after starting a move is one button to the new server', async ({ page }, info) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Move my account...' }).click();
	const dialog = page.getByRole('dialog', { name: 'Move my account' });
	await dialog.getByRole('textbox', { name: 'New account' }).fill('you@new.example');
	await dialog.getByRole('button', { name: 'Continue', exact: true }).click();
	await expect(dialog.getByText('Your communities and roles move to it')).toBeVisible();
	await expect(dialog.getByText("Older messages can't be read from the new account yet")).toBeVisible();
	await dialog.getByRole('button', { name: 'Continue in browser' }).click();
	await expect(dialog.getByText('Nothing changes until you confirm there.')).toBeVisible();
	const open = dialog.getByRole('link', { name: 'Open chat.new.example' });
	await expect(open).toHaveAttribute('href', /^https:\/\/chat\.new\.example\/settings\?finish-move=.+&as=you%40new\.example$/);
	await expect(open).toHaveAttribute('target', '_blank');
	await expect(open).toHaveAttribute('rel', 'noopener noreferrer');
	await expect(dialog.getByRole('button', { name: 'Copy your old address' })).toBeHidden();
	await shot(page, info, 'move-3-link');
	await dialog.getByText('Do it yourself').click();
	await expect(dialog.getByRole('button', { name: 'Copy your old address' })).toBeVisible();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog).toBeHidden();
});

test('a link to another account says so and cannot be confirmed', async ({ page }, info) => {
	await page.goto(link('other@new.example'));
	const dialog = page.getByRole('dialog', { name: 'Finish a move' });
	await expect(dialog.getByRole('textbox', { name: 'Old account' })).toHaveValue('you@old.example');
	await expect(dialog.getByText(WRONG)).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Confirm the move' })).toBeDisabled();
	await expect(page).toHaveURL(/\/settings$/);
	await shot(page, info, 'move-finish-wrong-account');
});

test('a link is kept through the sign-in and waits for the press', async ({ page }) => {
	// Signed out at the first load only.
	await page.addInitScript(() => {
		if (sessionStorage.getItem('was-signed-out')) localStorage.removeItem('mock-signed-out');
		else localStorage.setItem('mock-signed-out', '1');
		sessionStorage.setItem('was-signed-out', '1');
	});
	await page.goto('/settings?finish-move=you%40old.example');
	await expect(page).toHaveURL(/\/login\?next=/);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Finish a move' });
	await expect(dialog.getByRole('textbox', { name: 'Old account' })).toHaveValue('you@old.example');
	const confirm = dialog.getByRole('button', { name: 'Confirm the move' });
	await expect(confirm).toBeFocused();
	await expect(dialog.getByText('Step 1 of 2')).toBeVisible();
	await expect(page).toHaveURL(/\/settings$/);
	// A reload does not open it again.
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Sign-in' })).toBeVisible();
	await expect(dialog).toBeHidden();
});

test('finishing a move says what came along and can try the rest again', async ({ page }, info) => {
	await page.goto(link(''));
	const dialog = page.getByRole('dialog', { name: 'Finish a move' });
	await dialog.getByRole('button', { name: 'Confirm the move' }).click();
	await expect(dialog.getByText('3 communities came along')).toBeVisible();
	await expect(dialog.getByText('Could not reach: old.example')).toBeVisible();
	await shot(page, info, 'move-finish-result');
	await dialog.getByRole('button', { name: 'Try again' }).click();
	await expect(dialog.getByText('6 communities came along')).toBeVisible();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(dialog).toBeHidden();
});
