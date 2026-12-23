// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Signing out leaves no key in the browser: no encryption state, no session, no storage key.
import { expect, test, type Page } from '@playwright/test';
import { SVEN, device } from './helpers';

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
	await expect(other.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();

	await page.goto('/settings');
	await page.getByRole('button', { name: 'Log out' }).click();
	await expect.poll(async () => (await stored(page)).records.filter((r) => /^(engine|session)\//.test(r))).toEqual([]);
	// The other tab's client still runs; give it time to write, then load it again.
	await other.waitForTimeout(3000);
	expect((await stored(other)).records.filter((r) => /^(engine|session)\//.test(r))).toEqual([]);
	await other.reload();
	await expect(other.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeHidden();
	await expect(other.getByRole('button', { name: /sign in/i }).first()).toBeVisible();
	const left = await stored(other);
	expect(left.records.filter((r) => /^(engine|session)\//.test(r))).toEqual([]);
	expect(left.keys).toEqual([]);
});
