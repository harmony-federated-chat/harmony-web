// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Moving a community in the rail with the mouse, on the real backend. Tove is this spec's alone.
import { expect } from '@playwright/test';
import { test } from './csp';
import { device, person } from './helpers';

test('a community is dragged to the top of the rail and stays there', async ({ browser }) => {
	const t = await device(browser, person('tove').id);
	const rail = t.page.getByRole('navigation', { name: 'Communities' });
	await expect(t.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	for (const name of ['Alpha', 'Bravo', 'Charlie']) {
		await rail.getByRole('button', { name: 'Create a community' }).click();
		await t.page.getByLabel('Community name').fill(name);
		await t.page.getByRole('button', { name: 'Create', exact: true }).click();
		await expect(rail.getByRole('button', { name, exact: true })).toBeVisible();
	}
	const icons = rail.getByRole('button', { name: /^(Alpha|Bravo|Charlie)/ });
	const order = () => icons.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
	expect(await order()).toEqual(['Alpha', 'Bravo', 'Charlie']);

	const charlie = rail.getByRole('button', { name: 'Charlie', exact: true });
	const alpha = rail.getByRole('button', { name: 'Alpha', exact: true });
	const from = (await charlie.boundingBox())!;
	const to = (await alpha.boundingBox())!;
	await t.page.mouse.move(from.x + 24, from.y + 24);
	await t.page.mouse.down();
	await t.page.mouse.move(to.x + 24, to.y + 4, { steps: 8 });
	await t.page.mouse.move(to.x + 24, to.y + 5);
	await expect(rail.locator('.slot.above')).toHaveCount(1);
	await t.page.mouse.move(to.x + 24, to.y + 24, { steps: 2 });
	await t.page.mouse.move(to.x + 24, to.y + 25);
	await expect(rail.locator('.slot.frame')).toHaveCount(1);
	await t.page.mouse.move(to.x + 24, to.y + 4, { steps: 2 });
	await t.page.mouse.move(to.x + 24, to.y + 5);
	await t.page.mouse.up();
	await expect.poll(order).toEqual(['Charlie', 'Alpha', 'Bravo']);

	// Saved: the same after a reload.
	await t.page.waitForTimeout(1000);
	await t.page.reload();
	await expect.poll(order).toEqual(['Charlie', 'Alpha', 'Bravo']);

	// An open folder: the space around its list is the list's, not the end of the rail.
	const bravo = rail.getByRole('button', { name: 'Bravo', exact: true });
	await bravo.dragTo(alpha, { targetPosition: { x: 24, y: 24 } });
	await rail.getByRole('button', { name: 'Folder' }).click();
	const list = rail.getByRole('group', { name: 'In Folder' });
	await expect(list).toBeVisible();
	const start = (await charlie.boundingBox())!;
	const around = (await list.boundingBox())!;
	const hold = async (x: number, y: number) => {
		await t.page.mouse.move(x, y, { steps: 4 });
		await t.page.mouse.move(x, y + 1);
	};
	await t.page.mouse.move(start.x + 24, start.y + 24);
	await t.page.mouse.down();
	await hold(around.x + 28, around.y - 3);
	await expect(list.locator('.slot.above')).toHaveCount(1);
	await hold(around.x - 4, around.y + 10);
	await expect(list.locator('.slot.above')).toHaveCount(1);
	// Below it: after the folder, which is last here, so the line is under the list.
	await hold(around.x + 28, around.y + around.height + 1);
	await expect(rail.locator('.folder-list.below')).toHaveCount(1);
	await t.page.mouse.up();
	await expect.poll(order).toEqual(['Alpha', 'Bravo', 'Charlie']);
	await t.context.close();
});
