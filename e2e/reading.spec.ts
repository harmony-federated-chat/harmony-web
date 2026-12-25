// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// One's own status, the place in a channel and the search (U15, U9, U18), on the real backend.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { device, person } from './helpers';

async function createCommunity(page: Page, name: string) {
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill(name);
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
}

async function createChannel(page: Page, name: string, kind?: 'Voice') {
	await page.getByRole('button', { name: 'Create a channel', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'New channel' });
	if (kind) await dialog.getByRole('button', { name: kind, exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	const made = kind ? page.getByRole('button', { name: `Join voice channel ${name}` }) : page.getByRole('group', { name: 'Channels' }).getByRole('link', { name: new RegExp(`^${name}`) });
	await expect(made).toBeVisible();
}

/** Loses what the server says about who is online, as a connection may: then only the member
 * lists speak of it, and they do not know. Returns how many were lost. */
async function losePresence(page: Page) {
	const lost = { count: 0 };
	await page.routeWebSocket(/.*/, (ws) => {
		const server = ws.connectToServer();
		server.onMessage((message) => {
			const text = message.toString();
			if (!text.includes('presence.update')) return ws.send(message);
			const kept = typeof message === 'string' ? text.split('\n').filter((line) => !line.includes('presence.update')) : [];
			lost.count++;
			if (kept.length) ws.send(kept.join('\n'));
		});
	});
	return lost;
}

test('the corner keeps the chosen status while a community of one grows', async ({ browser }) => {
	const { context, page } = await device(browser, person('abel').id);
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const lost = await losePresence(page);
	await page.reload();
	const status = page.getByRole('combobox', { name: 'Your status' });
	await createCommunity(page, 'Alone');
	await page.getByRole('button', { name: '+ New category' }).click();
	const category = page.getByRole('dialog', { name: 'New category' });
	await category.getByRole('textbox').fill('Things');
	await category.getByRole('button', { name: 'Create', exact: true }).click();
	await createChannel(page, 'talk', 'Voice');
	await page.waitForTimeout(1500);
	expect(lost.count).toBeGreaterThan(0);
	await expect(status).toHaveValue('online');
	await status.selectOption('dnd');
	await createChannel(page, 'quiet');
	await page.waitForTimeout(1500);
	await expect(status).toHaveValue('dnd');
	await context.close();
});
