// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Signed profiles (harmony-chat §2.11.7) on the mock backend: the card in each state, and the
// question about the own profile, on the phone and in a wide window.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { closeMenu } from './menu';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

type App = {
	openProfile(u: string): void;
	profileOpen: unknown;
	own: { profile: { toConfirm: unknown } };
	backend: {
		mockProfile(u: string, s: string): void;
		mockToConfirm(v: Record<string, string>): void;
		confirmed: unknown[];
		shownProfiles: { bio?: string }[];
	};
};

async function start(page: Page) {
	await page.goto('/channels/@me');
	await expect(page.getByRole('navigation', { name: 'Communities' })).toBeVisible();
}

async function shoot(page: Page, name: string) {
	mkdirSync(SHOTS, { recursive: true });
	await page.screenshot({ path: `${SHOTS}/profile-${name}.png` });
}

test('the card in each state', async ({ page }, info) => {
	await start(page);
	for (const state of ['ok', 'doubt', 'invalid'] as const) {
		await page.evaluate((s) => {
			const app = (window as unknown as { __app: App }).__app;
			app.backend.mockProfile('u-cy', s);
			app.openProfile('u-cy');
		}, state);
		const card = page.getByTestId('profile-card');
		await expect(card.getByRole('button', { name: 'Message' })).toBeVisible();
		await expect(card.getByText('Could not be checked just now. It may be an older version.')).toHaveCount(state === 'doubt' ? 1 : 0);
		await expect(card.getByText('Verified')).toHaveCount(0);
		await expect(card.locator('.banner img')).toHaveCount(state === 'invalid' ? 0 : 1);
		await expect(card.locator('.face img')).toHaveCount(state === 'invalid' ? 0 : 1);
		if (state === 'invalid') await expect(card.getByRole('heading', { name: 'cy', exact: true })).toBeVisible();
		await shoot(page, `${info.project.name}-card-${state}`);
		await page.keyboard.press('Escape');
		await expect(card).toHaveCount(0);
	}
});

async function ask(page: Page) {
	// A phone comes up with the menu over the start page and its notice.
	if (await page.locator('.nav.open').count()) await closeMenu(page);
	await page.evaluate(() => (window as unknown as { __app: App }).__app.backend.mockToConfirm({ name: 'Mira V', bio: '' }));
	await page.getByRole('region', { name: 'Your profile' }).getByRole('button', { name: 'Check' }).click();
	const dialog = page.getByRole('dialog', { name: 'Is this still your profile?' });
	await expect(dialog.getByText('Mira V', { exact: true })).toBeVisible();
	await expect(dialog.getByText('No bio')).toBeVisible();
	return dialog;
}

const confirmed = (page: Page) => page.evaluate(() => (window as unknown as { __app: App }).__app.backend.confirmed);

test('the question about the own profile: nothing without the press, then yes', async ({ page }, info) => {
	await start(page);
	const dialog = await ask(page);
	await shoot(page, `${info.project.name}-dialog`);
	// What is on the screen and not asked about is told too, or the answer could not be signed.
	expect(await page.evaluate(() => (window as unknown as { __app: App }).__app.backend.shownProfiles.some((s) => s.bio !== undefined))).toBe(true);
	const yes = dialog.getByRole('button', { name: 'Yes, keep it' });
	const box = (await yes.boundingBox())!;
	expect(box.height).toBeGreaterThanOrEqual(44);
	expect(box.y + box.height).toBeLessThan(page.viewportSize()!.height);
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	expect(await confirmed(page)).toEqual([]);
	await shoot(page, `${info.project.name}-notice`);
	await page.getByRole('region', { name: 'Your profile' }).getByRole('button', { name: 'Check' }).click();
	await yes.click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole('region', { name: 'Your profile' })).toHaveCount(0);
	expect(await confirmed(page)).toEqual([{ name: 'Mira V', bio: '' }]);
});

test('"Change it" opens the settings with these values', async ({ page }, info) => {
	await start(page);
	const dialog = await ask(page);
	await dialog.getByRole('button', { name: 'Change it' }).click();
	await expect(page).toHaveURL(/\/settings/);
	await expect(page.getByRole('textbox', { name: 'Display name' })).toHaveValue('Mira V');
	await expect(page.getByTestId('own-profile').getByText('No bio')).toBeVisible();
	await shoot(page, `${info.project.name}-settings`);
	expect(await confirmed(page)).toEqual([]);
});

test('in a wide window: the question and the own card', async ({ page }, info) => {
	test.skip(info.project.name !== 'pixel', 'once is enough');
	await page.setViewportSize({ width: 1100, height: 800 });
	await start(page);
	const dialog = await ask(page);
	await shoot(page, 'wide-dialog');
	await dialog.getByRole('button', { name: 'Yes, keep it' }).click();
	await expect(dialog).toBeHidden();
	await page.evaluate(() => (window as unknown as { __app: App }).__app.openProfile('u-me'));
	await expect(page.getByTestId('profile-card').getByRole('link', { name: 'Edit profile' })).toBeVisible();
	await expect(page.getByTestId('profile-card').getByText('Loading')).toHaveCount(0);
	await shoot(page, 'wide-card-own');
});
