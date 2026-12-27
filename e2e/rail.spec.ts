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

	// An open folder is a column of its own: its head is the start of the folder, the space
	// below its icons the end.
	const bravo = rail.getByRole('button', { name: 'Bravo', exact: true });
	await bravo.dragTo(alpha, { targetPosition: { x: 24, y: 24 } });
	const folder = rail.getByRole('button', { name: /^Folder/ });
	await folder.click();
	await expect(folder).toHaveAttribute('aria-expanded', 'true');
	const list = rail.getByRole('group', { name: 'In Folder 1' });
	await expect(list).toBeVisible();
	const members = () => list.getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
	expect(await members()).toEqual(['Alpha', 'Bravo']);
	const column = (await rail.locator('.folder-column').boundingBox())!;
	const head = (await rail.locator('.folder-column .head').boundingBox())!;
	expect(column.x).toBe(72);
	const start = (await charlie.boundingBox())!;
	const hold = async (x: number, y: number) => {
		await t.page.mouse.move(x, y, { steps: 4 });
		await t.page.mouse.move(x, y + 1);
	};
	await t.page.mouse.move(start.x + 24, start.y + 24);
	await t.page.mouse.down();
	await hold(head.x + 36, head.y + 10);
	await expect(list.locator('.slot.above')).toHaveCount(1);
	await hold(column.x + 36, column.y + column.height - 30);
	await expect(list.locator('.slot.below')).toHaveCount(1);
	await t.page.mouse.up();
	await expect.poll(members).toEqual(['Alpha', 'Bravo', 'Charlie']);

	// Out again: onto the space below the rail's icons.
	await charlie.dragTo(rail.locator('.strip .end'));
	await expect.poll(members).toEqual(['Alpha', 'Bravo']);
	await expect(rail.locator('.strip').getByRole('button', { name: 'Charlie', exact: true })).toBeVisible();

	// A click on the folder closes the column.
	await folder.click();
	await expect(rail.locator('.folder-column')).toHaveCount(0);
	await t.context.close();
});
