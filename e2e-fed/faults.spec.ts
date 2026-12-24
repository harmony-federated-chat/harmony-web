// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Across two servers: boel (server b) is in a community of agnes (server a). The community is
// still there after a reload (U1), and a file posted in it opens (K1).
import { readFile, rm, writeFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { test } from '../e2e/csp';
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

/** Stops or starts server b of this run's stack (scripts/e2e-fed.sh does it). */
async function serverB(word: 'stop' | 'start') {
	await rm('/ctl/done', { force: true });
	await writeFile('/ctl/ask', word);
	await expect.poll(() => readFile('/ctl/done', 'utf8').catch(() => ''), { timeout: 60_000 }).toContain(word);
}

// The community is on server b, alma's account on server a (P1, P6).
test('a community stays while its server does not answer, and comes back by itself', async ({ browser }) => {
	test.setTimeout(360_000);
	const { k: alma, l: bea } = await community(browser, 'astrid', 'birk');
	const log = alma.page.getByRole('log');
	await alma.page.getByRole('textbox', { name: /^Message/ }).fill('written before the outage');
	await alma.page.getByRole('textbox', { name: /^Message/ }).press('Enter');
	await expect(bea.page.getByRole('log').getByText('written before the outage')).toBeVisible({ timeout: 30_000 });
	const rail = alma.page.getByRole('navigation', { name: 'Communities' });
	const there = rail.getByRole('button', { name: 'Fed voice', exact: true });
	const gone = rail.getByRole('button', { name: /The server b\.localhost.* is not answering/ });
	try {
		await serverB('stop');
		await expect(gone).toBeVisible({ timeout: 60_000 });
		await expect(log.getByText('written before the outage')).toBeVisible();

		// Also a start of the app while the server is down keeps its place.
		await alma.page.reload();
		await expect(gone).toBeVisible({ timeout: 60_000 });
		await expect(alma.page.getByText(/is not answering\. This community comes back by itself/).first()).toBeVisible();
	} finally {
		await serverB('start');
	}
	await expect(there).toBeVisible({ timeout: 120_000 });
	await expect(log.getByText('written before the outage')).toBeVisible({ timeout: 60_000 });
});
