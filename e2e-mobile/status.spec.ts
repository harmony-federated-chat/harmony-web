// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A community emoji as the custom status on a phone (mock backend).
import { expect } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

test('a community emoji set as status is a picture, chosen with no community open', async ({ page }, info) => {
	await page.goto('/settings');
	await page.getByRole('button', { name: /status/i }).first().click();
	const dialog = page.getByRole('dialog', { name: 'Set status' });
	await dialog.getByRole('button', { name: 'Choose an emoji' }).click();
	await page.getByRole('dialog', { name: 'Status emoji picker' }).getByRole('button', { name: ':latte:' }).click();
	await expect(dialog.getByRole('button', { name: 'Choose an emoji' }).getByRole('img', { name: ':latte:' })).toBeVisible();
	await dialog.getByRole('textbox', { name: 'Status text' }).fill('Break');
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-status-dialog.png` });
	await dialog.getByRole('button', { name: 'Save' }).click();
	await expect(dialog).toBeHidden();
	const line = page.locator('.muted', { hasText: 'Break' });
	await expect(line.getByRole('img', { name: ':latte:' })).toBeVisible();
	await line.scrollIntoViewIfNeeded();
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-status-shown.png` });
});

test('the picture shows in the member list', async ({ page }, info) => {
	await page.goto('/channels/@me');
	await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Communities', exact: true }).click();
	await page.getByRole('group', { name: 'Channels' }).getByRole('link').first().click();
	await expect(page.getByRole('log')).toBeVisible();
	await page.waitForFunction(() => Object.values((window as any).__app.expressions).some((x: any) => x.emoji.length));
	await page.evaluate(() => {
		const app = (window as any).__app;
		const [communityId, x] = Object.entries<any>(app.expressions).find(([, x]) => x.emoji.length)!;
		const custom = { communityId, id: x.emoji[0].id, name: x.emoji[0].name };
		app.handleEvent({ type: 'status', userId: 'u-cy', status: { custom: { emoji: { custom }, text: 'Around' }, activity: null } });
	});
	await page.getByRole('button', { name: 'Toggle member list' }).click();
	const row = page.getByRole('button', { name: /^Cy Okafor, .*open profile/ });
	await expect(row.getByRole('img', { name: /^:.+:$/ })).toBeVisible();
	await row.scrollIntoViewIfNeeded();
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-status-members.png` });
});
