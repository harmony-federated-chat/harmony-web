// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Across two servers: boel (server b) is in a community of agnes (server a). The community is
// still there after a reload (U1), and a file posted in it opens (K1).
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { community } from './helpers';

test('a community of another server survives a reload and its files open', async ({ browser }) => {
	test.setTimeout(240_000);
	const { k: boel, l: agnes } = await community(browser, 'boel', 'agnes');
	const box = (page: typeof boel.page) => page.getByRole('textbox', { name: /^Message/ });
	await expect(box(agnes.page)).toBeVisible();
	await agnes.page.locator('input[type=file]').setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('across two servers') });
	await box(agnes.page).fill('a file for you');
	await box(agnes.page).press('Enter');
	await expect(boel.page.getByRole('log').getByText('note.txt')).toBeVisible({ timeout: 30_000 });
	const url = boel.page.url();

	await boel.page.reload();
	await expect(boel.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Fed voice' })).toBeVisible({ timeout: 30_000 });
	expect(boel.page.url()).toBe(url);
	await expect(boel.page.getByRole('log').getByText('note.txt')).toBeVisible({ timeout: 30_000 });
	const download = boel.page.waitForEvent('download');
	await boel.page.getByRole('log').getByRole('button', { name: 'Save' }).click();
	expect((await readFile(await (await download).path())).toString()).toBe('across two servers');
});
