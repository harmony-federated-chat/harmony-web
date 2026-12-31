// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The way about on a phone: the menu button at the top left and the drawer it opens.
import { expect, type Page } from '@playwright/test';

export const menuButton = (page: Page) => page.getByRole('button', { name: 'Open navigation' });
export const drawer = (page: Page) => page.locator('.nav');
export const rail = (page: Page) => page.getByRole('navigation', { name: 'Communities' });

/** The start page: a phone comes up with the drawer on the conversations. */
export async function start(page: Page) {
	await page.goto('/channels/@me');
	await expect(page.locator('.nav.open')).toBeVisible();
}

export async function openMenu(page: Page) {
	// The last one is on top: a thread list or a search lies over the chat and its button.
	if (!(await page.locator('.nav.open').count())) await menuButton(page).last().click();
	await expect(page.locator('.nav.open')).toBeVisible();
}

export async function closeMenu(page: Page) {
	await page.getByRole('button', { name: 'Close navigation' }).click({ position: { x: page.viewportSize()!.width - 8, y: 300 } });
	await expect(drawer(page)).toBeHidden();
}

/** The drawer on the channels of the first community. */
export async function openCommunity(page: Page) {
	await openMenu(page);
	await rail(page).locator('.slot button[title]').first().click();
	await expect(page.getByRole('group', { name: 'Channels' })).toBeVisible();
	// The page has gone on to its first channel: a screen opened before that would be closed by it.
	await expect(page).toHaveURL(/\/channels\/(?!@me)[^/]+\/[^/?]+/);
}
