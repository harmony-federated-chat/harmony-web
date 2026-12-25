// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Server administration on the real backend (F2h): a server administrator (a Pocket ID
// administrator) makes and revokes a signup link, changes a server setting, and makes a login
// link for another user, who then sees it under Settings, Sessions. Sensitive changes may open
// the step-up popup, where the administrator confirms with a passkey.
import { expect } from '@playwright/test';
import { test } from './csp';
import { ADMIN, IVAN, device, idpPasskey, maybeStepUp, stepUp } from './helpers';

test('an administrator: signup links, a server setting and a login link', async ({ browser }) => {
	test.setTimeout(300_000);
	const a = await device(browser, ADMIN);
	const page = a.page;
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const passkeys = await idpPasskey(a.context);
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Administration', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Administration', level: 1 })).toBeVisible();

	// --- A signup link: made (its address is shown), listed, then revoked.
	const links = page.getByTestId('signup-links');
	await expect(links.getByText('No open links.')).toBeVisible();
	await maybeStepUp(page, passkeys, () => links.getByRole('button', { name: 'Make a signup link' }).click(), () =>
		expect(links.getByTestId('signup-link')).toHaveCount(1)
	);
	await expect(links.getByTestId('admin-link-url')).toContainText('http');
	await maybeStepUp(page, passkeys, () => links.getByRole('button', { name: 'Delete signup link' }).click(), () =>
		expect(links.getByText('No open links.')).toBeVisible()
	);

	// --- A setting: who of this server may create communities. It persists, and is put back.
	const settings = page.getByTestId('server-settings');
	const local = settings.getByRole('button', { name: /^(Everyone|Only administrators)$/ }).first();
	const before = (await local.textContent())!.trim();
	const after = before === 'Everyone' ? 'Only administrators' : 'Everyone';
	await maybeStepUp(page, passkeys, () => local.click(), () => expect(local).toHaveText(after));
	await page.reload();
	await page.getByRole('button', { name: 'Administration', exact: true }).click();
	await expect(page.getByTestId('server-settings').getByRole('button', { name: after, exact: true }).first()).toBeVisible();
	const back = page.getByTestId('server-settings').getByRole('button', { name: after, exact: true }).first();
	await maybeStepUp(page, passkeys, () => back.click(), () => expect(page.getByTestId('server-settings').getByRole('button', { name: before, exact: true }).first()).toBeVisible());

	// --- A login link for Ivan, shown once.
	await page.getByRole('textbox', { name: 'Search users' }).fill('ivan');
	await page.getByTestId('admin-user-ivan').click();
	const picked = page.getByRole('region', { name: 'Selected user' }).or(page.locator('[aria-label="Selected user"]'));
	await expect(picked).toBeVisible();
	await maybeStepUp(page, passkeys, () => picked.getByRole('button', { name: 'Make a login link' }).click(), () => expect(picked.getByTestId('admin-link-url')).toContainText('http'));

	// --- Changing an e-mail address is confirmed, for another user and for oneself. A cancelled
	// confirmation saves nothing.
	const email = picked.getByRole('textbox', { name: 'Email' });
	await email.fill('ivan.new@example.org');
	await stepUp(page, passkeys, () => picked.getByRole('button', { name: 'Save', exact: true }).click());
	await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
	await expect(picked).toContainText('ivan.new@example.org');

	await email.fill('ivan.not@example.org');
	const popup = page.waitForEvent('popup');
	await picked.getByRole('button', { name: 'Save', exact: true }).click();
	const first = await popup;
	// The page says where to confirm, and can bring the one window there is back.
	const confirm = page.getByRole('dialog', { name: 'Confirm it is you' });
	await expect(confirm).toContainText('Confirm in the window that just opened.');
	await expect(confirm.getByRole('button', { name: 'Open it again' })).toBeFocused();
	const windows = page.context().pages().length;
	await confirm.getByRole('button', { name: 'Open it again' }).click();
	expect(page.context().pages().length).toBe(windows);
	expect(first.isClosed()).toBe(false);
	await first.close();
	await expect(confirm).toBeHidden();
	await expect(page.getByText('Not saved: The confirmation was cancelled.')).toBeVisible();
	await expect(picked).not.toContainText('ivan.not@example.org');

	await page.getByRole('button', { name: 'Account', exact: true }).click();
	const mine = page.getByRole('textbox', { name: 'Email' });
	const save = page.getByRole('button', { name: 'Save', exact: true });
	const own = await mine.inputValue();
	await mine.fill('admin.not@example.org');
	const second = page.waitForEvent('popup');
	await save.click();
	await (await second).close();
	await expect(page.getByText('Not saved: The confirmation was cancelled.')).toBeVisible();
	await expect(mine).toHaveValue(own);
	await expect(save).toBeEnabled();
	// The identity provider throttles sign-ins: leave a gap between confirmations.
	await page.waitForTimeout(3000);
	await mine.fill('admin.new@example.org');
	await stepUp(page, passkeys, () => save.click());
	await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
	await page.reload();
	await expect(mine).toHaveValue('admin.new@example.org');

	// --- Ivan sees that a link was made, under Sessions.
	const i = await device(browser, IVAN);
	await expect(i.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await i.page.goto('/settings');
	await i.page.getByRole('button', { name: 'Sessions', exact: true }).click();
	const record = i.page.getByTestId('admin-link-record').first();
	await expect(record).toBeVisible();
	await expect(record).toContainText('Made by');
	// Ivan signed in while the link was valid, which counts as used.
	await expect(record).toContainText('someone signed in with it');

	// --- Adding a passkey needs none: the identity provider opens, still signed in. Ivan has
	// no passkey yet, so it asks him for one first.
	await i.page.getByRole('button', { name: 'Account', exact: true }).click();
	const opened = i.page.waitForEvent('popup');
	await i.page.getByRole('button', { name: 'Add or rename passkeys' }).click();
	const idp = await opened;
	await expect(idp.getByText('Set up your passkey')).toBeVisible();
	expect(new URL(idp.url()).pathname).toBe('/signup/add-passkey');
});
