// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A DM call across the servers (V1h, V1l): bruno (server b) and arne (server a) share a community,
// bruno writes to arne (a DM between two servers), calls; arne's client rings, she declines, then
// accepts a second call and both hear each other.
import { expect, type Page } from '@playwright/test';
import { test } from '../e2e/csp';
import { bothHear, call, community, connected, origin } from './helpers';

const ring = (page: Page) => page.getByRole('alertdialog', { name: 'Incoming call' });
const timeline = (page: Page) => page.getByRole('log');

test('a DM call across the servers rings, is declined, and a second call is accepted', async ({ browser }) => {
	test.setTimeout(300_000);
	const { k: o, l: p } = await community(browser, 'bruno', 'arne');
	// bruno (b) writes to arne (a) from the member list; arne accepts the request.
	const members = o.page.getByRole('complementary', { name: 'Members' });
	if (!(await members.isVisible())) await o.page.getByRole('button', { name: 'Toggle member list' }).click();
	await members.getByRole('button', { name: /^arne Test, .*open profile/ }).click();
	await o.page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Message' }).click();
	const lane = o.page.locator('[data-extra]').first();
	const box = lane.getByRole('textbox', { name: /^Message/ });
	await box.fill('hello across');
	await box.press('Enter');
	await expect(lane.getByText('hello across')).toBeVisible();
	await o.page.getByRole('button', { name: 'Open as main chat' }).click();
	await expect(o.page).toHaveURL(/\/channels\/@me\/(?!draft)[^/]+$/);
	const dmUrl = o.page.url();
	await p.page.goto(`${origin('a')}/channels/@me`);
	await p.page.getByRole('button', { name: /Message requests/ }).click();
	await p.page.getByRole('dialog', { name: 'Message requests' }).getByRole('button', { name: 'Accept' }).click();
	await expect(timeline(p.page).getByText('hello across')).toBeVisible();
	expect(dmUrl).toContain('/channels/@me/');

	// The first call: arne is rung (from the other server) and declines, which ends it for bruno.
	await o.page.getByRole('button', { name: 'Start a call' }).click();
	await expect(ring(p.page)).toContainText('bruno Test is calling');
	await expect(call(o.page)).toContainText('Calling arne Test...');
	await ring(p.page).getByRole('button', { name: 'Decline' }).click();
	await expect(ring(p.page)).toHaveCount(0);
	await expect(o.page.getByText('arne Test declined the call.')).toBeVisible();
	await expect(call(o.page)).toHaveCount(0);
	await expect(timeline(o.page).getByText('Call declined')).toBeVisible();

	// The second: arne accepts; both connect and hear each other, decrypted.
	await o.page.getByRole('button', { name: 'Start a call' }).click();
	await expect(ring(p.page)).toContainText('bruno Test is calling');
	await ring(p.page).getByRole('button', { name: 'Accept' }).click();
	await connected(p.page, 'arne (a)');
	await connected(o.page, 'bruno (b)');
	await bothHear(o.page, p.page);
	await call(p.page).getByRole('button', { name: 'Leave call' }).click();
	await expect(o.page.getByText('arne Test left the call.')).toBeVisible();
	await expect(call(o.page)).toHaveCount(0);
	await expect(timeline(o.page).getByText('Call, less than a minute')).toBeVisible();
});
