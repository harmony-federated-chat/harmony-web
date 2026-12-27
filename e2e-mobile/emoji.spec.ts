// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The emoji of other communities on a phone (mock backend).
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

async function shot(page: Page, info: { project: { name: string } }, name: string) {
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
}

async function openDm(page: Page) {
	await page.goto('/channels/@me/dm-ada');
	await expect(page.getByRole('log').locator('.msg').first()).toBeVisible();
}

const box = (page: Page) => page.getByRole('textbox', { name: 'Message Ada Lindqvist' });
const picker = (page: Page) => page.getByRole('dialog', { name: /picker$/ });
const last = (page: Page) => page.getByRole('log').locator('.msg').last();

test('emoji of my communities in a direct message: picker, suggestion, the message', async ({ page }, info) => {
	await openDm(page);
	await page.getByRole('button', { name: 'Emoji and stickers' }).tap();
	await expect(picker(page).getByRole('heading', { name: 'Open Hardware Club' })).toBeVisible();
	await expect(picker(page).getByRole('heading', { name: 'Fediverse Café' })).toBeVisible();
	await shot(page, info, 'emoji-foreign-picker');
	await picker(page).getByRole('button', { name: ':latte:' }).click();
	await expect(box(page)).toHaveValue(/<:latte:/);
	await box(page).press('Enter');
	await expect(last(page).getByRole('img', { name: ':latte:' })).toBeVisible();

	await box(page).fill(':part');
	await page.getByRole('listbox').getByRole('button', { name: /:party:/ }).first().click();
	await box(page).press('Enter');
	await expect(last(page).getByRole('img', { name: ':party:' })).toHaveAttribute('title', ':party:');
	await shot(page, info, 'emoji-foreign-message');
});

test('an emoji from a community I am not in shows, as does its reaction', async ({ page }, info) => {
	await openDm(page);
	await page.evaluate(() => (window as any).__app.backend.mockForeignEmoji('dm-ada'));
	const msg = last(page);
	await expect(msg.locator('.md').getByRole('img', { name: ':bongo:' })).toBeVisible();
	const chip = msg.getByRole('list', { name: 'Reactions' }).getByRole('button', { name: /:bongo: 1/ });
	await expect(chip.locator('img')).toBeVisible();
	await expect(chip).toHaveAttribute('title', /^:bongo:/);
	await chip.click();
	await expect(msg.getByRole('button', { name: ':bongo: 2, remove your reaction' })).toBeVisible();
	await shot(page, info, 'emoji-not-member');
});

test('what cannot be sent here is dimmed with why, and a sent one is told of', async ({ page }, info) => {
	await openDm(page);
	await page.evaluate(() => (window as any).__app.backend.mockNoPictures('dm-ada'));
	await page.getByRole('button', { name: 'Emoji and stickers' }).tap();
	const latte = picker(page).getByRole('button', { name: ':latte:' });
	await expect(latte).toHaveAttribute('aria-disabled', 'true');
	await expect(picker(page).getByText("Can't send here").first()).toBeVisible();
	await shot(page, info, 'emoji-foreign-dimmed');
	await latte.click({ force: true });
	await expect(box(page)).toHaveValue('');
	await picker(page).getByRole('button', { name: 'Stickers' }).click();
	await expect(picker(page).getByText('Only usable there').first()).toBeVisible();
	await page.keyboard.press('Escape');
	await box(page).fill('x <:latte:' + (await page.evaluate(() => (window as any).__app.expressions['co-cafe'].emoji[0].id)) + '>');
	await box(page).press('Enter');
	await expect(page.getByText('An emoji was sent as text.')).toBeVisible();
	await expect(last(page)).toContainText(':latte:');
});

test('the picker fetches the pictures that are scrolled to, not all of them', async ({ page }) => {
	await openDm(page);
	await page.evaluate(async () => {
		const backend = (window as any).__app.backend;
		for (let i = 0; i < 200; i++) await backend.createEmoji('co-rust', `many_${i}`, new File([], 'x.png'));
		const load = backend.loadPicture.bind(backend);
		(window as any).__asked = 0;
		backend.loadPicture = (ref: any) => (('expression' in ref && (window as any).__asked++), load(ref));
	});
	await page.getByRole('button', { name: 'Emoji and stickers' }).tap();
	await expect(picker(page).getByRole('button', { name: ':latte:' }).locator('img')).toBeVisible();
	expect(await page.evaluate(() => (window as any).__asked)).toBeLessThan(150);
	await picker(page).getByRole('button', { name: ':many_199:' }).scrollIntoViewIfNeeded();
	await expect(picker(page).getByRole('button', { name: ':many_199:' }).locator('img')).toBeVisible();
});
