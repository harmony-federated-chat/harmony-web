// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Signing out leaves no key in the browser: no encryption state, no session, no storage key. Nor does a session
// that was ended from another device while the browser was closed.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { SVEN, device, idpPasskey, maybeStepUp, person } from './helpers';

/** The names of the records in the browser's store, and of its keys. */
function stored(page: Page) {
	return page.evaluate(
		() =>
			new Promise<{ records: string[]; keys: string[] }>((resolve, reject) => {
				const open = indexedDB.open('harmony');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction(['records', 'keys']);
					const records = tx.objectStore('records').getAllKeys();
					const keys = tx.objectStore('keys').getAllKeys();
					tx.oncomplete = () => {
						open.result.close();
						resolve({ records: records.result.map(String), keys: keys.result.map(String) });
					};
				};
			})
	);
}

test('signing out leaves no key behind, also with a second tab open', async ({ browser }) => {
	const { context, page } = await device(browser, SVEN);
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await expect.poll(async () => (await stored(page)).records.filter((r) => r.startsWith('engine/')).length).toBe(1);
	const other = await context.newPage();
	await other.goto('/');
	await expect(other.getByRole('heading', { name: 'Harmony was opened somewhere else' })).toBeVisible();

	await page.goto('/settings');
	await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Sign out' }).click();
	// Sven's only device, without a key backup: signing out asks.
	await page.getByRole('button', { name: 'Sign out anyway' }).click();
	// The page loads again after the sign-out, which may cut a look at its storage short.
	await expect(async () => {
		expect((await stored(page)).records.filter((r) => /^(engine|session)\//.test(r))).toEqual([]);
	}).toPass({ timeout: 30_000 });
	// The waiting tab goes on to the sign-in page by itself.
	await expect(other.getByRole('button', { name: /sign in/i }).first()).toBeVisible();
	// Give it time to write, then load it again.
	await other.waitForTimeout(3000);
	expect((await stored(other)).records.filter((r) => /^(engine|session)\//.test(r))).toEqual([]);
	await other.reload();
	await expect(other.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeHidden();
	await expect(other.getByRole('button', { name: /sign in/i }).first()).toBeVisible();
	const left = await stored(other);
	expect(left.records.filter((r) => /^(engine|session)\//.test(r))).toEqual([]);
	expect(left.keys).toEqual([]);
});

test('a session ended while the browser was closed says so, and its keys go at the second answer', async ({ browser }) => {
	const user = person('pavel').id;
	const home = (page: Page) => page.getByRole('heading', { name: 'Direct messages', level: 2 });
	const own = async (page: Page) => (await stored(page)).records.filter((r) => /^(engine|session)\//.test(r));
	const phone = await device(browser, user);
	await expect(home(phone.page)).toBeVisible();
	const laptop = await device(browser, user);
	const notice = phone.page.getByRole('region', { name: 'New sign-ins' });
	const passkeys = await idpPasskey(phone.context);
	// The notice comes a moment before the new device has asked; until then "Approve" says so.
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
	await expect.poll(async () => (await own(laptop.page)).length).toBe(2);
	await laptop.page.close();

	await phone.page.goto('/settings');
	await phone.page.getByRole('button', { name: 'Sessions' }).click();
	await phone.page.getByRole('button', { name: /^Sign out (?!all)/ }).click();
	const ask = phone.page.getByRole('dialog', { name: /^Sign out / });
	await ask.getByRole('button', { name: 'Yes, just sign it out' }).click();
	await expect(ask).toBeHidden();
	await expect(phone.page.getByRole('button', { name: /^Sign out (?!all)/ })).toHaveCount(0);

	const page = await laptop.context.newPage();
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'You are signed out' })).toBeVisible();
	await expect(page.getByText(/This device was signed out by /)).toBeVisible();
	// The first answer deletes nothing.
	expect(await own(page)).toHaveLength(2);
	await expect.poll(() => own(page), { timeout: 60_000 }).toEqual([]);
	expect((await stored(page)).keys).toEqual([]);
	await page.reload();
	await expect(page.getByText(/This device was signed out by /)).toBeVisible();
	await expect(page.getByRole('button', { name: /sign in/i }).first()).toBeVisible();
});
