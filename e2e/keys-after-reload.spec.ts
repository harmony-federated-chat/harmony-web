// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { VERA, WALT, YARA, ZOE, device, send, timeline } from './helpers';

/** Somebody accepts an invite and the inviter, whose device has to add them to the encryption
 * group, reloads the page in the middle of it and writes. The pauses before the reload fall
 * before the lease is worked on, while the commit is made, around its arrival at the server, and
 * after it. */
const pauses = [0, 60, 150, 400];
/** A lost lease takes the server 30 s to give out again, and a lost commit lost the message. */
const limit = 10_000;

const pairs = [
	{ name: 'yara and zoe', inviter: YARA, invited: ZOE },
	{ name: 'vera and walt', inviter: VERA, invited: WALT }
];

test.describe.configure({ mode: 'parallel' });

async function community(page: Page, name: string) {
	await page.goto('/channels/@me');
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill(name);
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const url = page.url();
	await page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await page.getByLabel('Invite link').inputValue();
	await page.keyboard.press('Escape');
	return { url, invite };
}

for (const { name, inviter, invited } of pairs)
	test(`a message written after a reload right after a join is read soon (${name})`, async ({ browser }) => {
		const a = await device(browser, inviter);
		await expect(a.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
		const b = await device(browser, invited);
		await expect(b.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
		for (const pause of pauses) {
			const { url, invite } = await community(a.page, `Pause ${pause}`);
			await b.page.goto(invite);
			await b.page.getByRole('button', { name: 'Accept invite' }).click();
			await expect(b.page).toHaveURL(url);
			await a.page.waitForTimeout(pause);
			await a.page.reload();
			await send(a.page, `after ${pause} ms`);
			await expect(timeline(b.page).getByText(`after ${pause} ms`)).toBeVisible({ timeout: limit });
		}
		await a.context.close();
		await b.context.close();
	});
