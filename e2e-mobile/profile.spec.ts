// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The profile card on the mock backend: what stands where, on the phone (from the bottom edge) and
// in a wide window (beside the press).
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { mkdirSync } from 'node:fs';

const SHOTS = process.env.SHOTS_DIR ?? 'test-results-mobile/shots';

type App = {
	openProfile(u: string, c?: string, d?: string, near?: { left: number; top: number; right: number; bottom: number }): void;
	statuses: Record<string, unknown>;
	backend: { setBio(b: string): Promise<void>; profileOf(u: string, s: unknown): Promise<Record<string, unknown>> };
};

async function start(page: Page) {
	await page.goto('/channels/@me');
	await expect(page.getByRole('navigation', { name: 'Main' }).or(page.getByRole('navigation', { name: 'Communities' })).first()).toBeVisible();
	await page.evaluate(() => {
		const app = (window as unknown as { __app: App }).__app;
		const profileOf = app.backend.profileOf.bind(app.backend);
		// What the mock lacks: a long bio, the dates, and many roles for one person.
		app.backend.profileOf = async (u, s) => {
			const v = await profileOf(u, s);
			const roles = v.roles as { id: string; name: string }[];
			return {
				...v,
				created: 1_600_000_000_000,
				...(u === 'u-cy' ? { bio: 'Boards, firmware and too much solder.\nI review PRs on weekends.\nAsk me about KiCad.\nAnd about the reflow oven.' } : {}),
				...(u === 'u-dee' ? { roles: [...roles, ...Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, name: i ? `role ${i}` : 'a_role_with_a_very_long_name_that_cannot_wrap_anywhere', position: 0 }))] } : {})
			};
		};
	});
}

const open = (page: Page, user: string, community?: string, near?: { left: number; top: number }) =>
	page.evaluate(([u, c, n]) => (window as unknown as { __app: App }).__app.openProfile(u as string, (c as string) ?? undefined, undefined, n ? { ...(n as { left: number; top: number }), right: (n as { left: number }).left, bottom: (n as { top: number }).top } : undefined), [user, community, near] as const);

async function shoot(page: Page, name: string) {
	mkdirSync(SHOTS, { recursive: true });
	for (const theme of ['dark', 'light']) {
		await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
		await page.screenshot({ path: `${SHOTS}/${name}-${theme}.png` });
	}
	await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
}

/** Nothing sticks out of the card. */
async function fits(page: Page) {
	const card = page.getByRole('dialog').filter({ has: page.getByTestId('profile-card') });
	expect(await card.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
}

test("the card on the phone: from the bottom edge, the picture over the banner, the rest behind More", async ({ page }, info) => {
	await start(page);
	await open(page, 'u-cy', 'co-hw');
	const dialog = page.getByRole('dialog', { name: 'Cy Okafor' });
	await expect(dialog.getByRole('button', { name: 'Message' })).toBeVisible();
	// The focus goes into the card.
	expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
	await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0);
	await expect(dialog.getByRole('heading', { name: 'Profile' })).toHaveCount(0);
	await expect(dialog.locator('.banner img')).toBeVisible();
	const d = (await dialog.boundingBox())!;
	const view = page.viewportSize()!;
	expect(Math.abs(d.y + d.height - view.height)).toBeLessThan(2);
	expect(d.width).toBeGreaterThan(view.width - 2);
	const b = (await dialog.locator('.banner').boundingBox())!;
	const a = (await dialog.getByRole('img', { name: 'Cy Okafor' }).boundingBox())!;
	expect(a.y).toBeLessThan(b.y + b.height);
	// The long bio is cut until asked for.
	const bio = dialog.locator('.bio');
	const cut = (await bio.boundingBox())!.height;
	await dialog.getByRole('button', { name: 'Show all' }).click();
	expect((await bio.boundingBox())!.height).toBeGreaterThan(cut);
	await dialog.getByRole('button', { name: 'Show less' }).click();
	await fits(page);
	await shoot(page, `${info.project.name}-other`);
	const more = dialog.getByRole('button', { name: 'More' });
	expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	await more.click();
	await expect(dialog.getByRole('menuitem')).toHaveText(['Report this server', 'Block']);
	await shoot(page, `${info.project.name}-menu`);
	// Escape closes the menu, then the card; a press outside closes it too.
	await page.keyboard.press('Escape');
	await expect(dialog.getByRole('menu')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await page.waitForFunction(() => !(window as unknown as { __app: { profileOpen: unknown } }).__app.profileOpen);
	await open(page, 'u-cy', 'co-hw');
	await expect(dialog).toBeVisible();
	await page.mouse.click(10, 10);
	await expect(dialog).toBeHidden();
});

test("one's own card: Edit profile, a status to set, and nothing to block", async ({ page }, info) => {
	await start(page);
	await page.evaluate(() => {
		(window as unknown as { __app: App }).__app.statuses['u-me'] = { custom: null, activity: null };
	});
	await open(page, 'u-me');
	const dialog = page.getByRole('dialog', { name: 'Mira Voss' });
	await expect(dialog.getByRole('link', { name: 'Edit profile' })).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Set a status' })).toBeVisible();
	await expect(dialog.getByText('Loading')).toHaveCount(0);
	await shoot(page, `${info.project.name}-own`);
	await dialog.getByRole('button', { name: 'More' }).click();
	await expect(dialog.getByRole('menuitem')).toHaveText(['Set status']);
});

test('roles: × and + for who may manage them, many folded away, all within 320 px', async ({ page }, info) => {
	await start(page);
	await open(page, 'u-dee', 'co-hw');
	const dialog = page.getByRole('dialog', { name: 'Dee Marchetti' });
	await expect(dialog.getByRole('button', { name: /more$/ })).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Remove mod' })).toBeVisible();
	await shoot(page, `${info.project.name}-admin`);
	await dialog.getByRole('button', { name: 'Remove mod' }).click();
	await expect(dialog.getByRole('button', { name: 'Remove mod' })).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Add role' }).click();
	await dialog.getByRole('menuitem', { name: 'mod' }).click();
	await expect(dialog.getByRole('button', { name: 'Remove mod' })).toBeVisible();
	await page.setViewportSize({ width: 320, height: 480 });
	await dialog.getByRole('button', { name: /more$/ }).click();
	await fits(page);
	// Low window: the card scrolls, and the button can be reached.
	await dialog.getByRole('button', { name: 'Message' }).scrollIntoViewIfNeeded();
	await expect(dialog.getByRole('button', { name: 'Message' })).toBeInViewport();
});

test('in a wide window the card stands beside what was pressed', async ({ page }, info) => {
	test.skip(info.project.name !== 'pixel', 'once is enough');
	await page.setViewportSize({ width: 1100, height: 800 });
	await start(page);
	for (const [user, community, name] of [['u-cy', 'co-hw', 'wide-other'], ['u-me', undefined, 'wide-own'], ['u-dee', 'co-hw', 'wide-admin']] as const) {
		await open(page, user, community, { left: 700, top: 120 });
		const card = page.getByTestId('profile-card');
		await expect(card.locator('.main')).toBeVisible();
		await expect(card.getByText('Loading')).toHaveCount(0);
		if (community) await expect(card.getByRole('button', { name: 'Add role' })).toBeVisible();
		const b = (await card.boundingBox())!;
		expect(b.width).toBeLessThanOrEqual(322);
		await shoot(page, name);
		await page.keyboard.press('Escape');
		await expect(card).toHaveCount(0);
	}
});
