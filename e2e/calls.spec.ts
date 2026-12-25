// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// DM calls (V1h) on the real stack: Oscar calls Pia, Pia's client rings, she declines; Oscar
// calls again, she accepts and both are in the call. The ended calls show in the DM timeline.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { OSCAR, PIA, composer, device, send, timeline } from './helpers';

const call = (page: Page) => page.getByRole('region', { name: 'Voice call' });
const ring = (page: Page) => page.getByRole('alertdialog', { name: 'Incoming call' });

/** A link followed inside the page: a reload would end the call. */
const follow = (page: Page, path: string) =>
	page.evaluate((href) => {
		const a = Object.assign(document.createElement('a'), { href });
		document.body.append(a);
		a.click();
		a.remove();
	}, path);

test('a DM call rings, is declined, and a second call is accepted', async ({ browser }) => {
	test.setTimeout(240_000);
	const o = await device(browser, OSCAR);
	await expect(o.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await o.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await o.page.getByLabel('Community name').fill('Calls');
	await o.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(o.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const home = o.page.url();
	await o.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await o.page.getByLabel('Invite link').inputValue();
	await o.page.keyboard.press('Escape');
	const p = await device(browser, PIA);
	await expect(p.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await p.page.goto(invite);
	await p.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(p.page).toHaveURL(home);

	// Oscar writes to Pia from the member list; Pia accepts the request.
	const members = o.page.getByRole('complementary', { name: 'Members' });
	if (!(await members.isVisible())) await o.page.getByRole('button', { name: 'Toggle member list' }).click();
	await members.getByRole('button', { name: /^pia Test, .*open profile/ }).click();
	await o.page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Message' }).click();
	const lane = o.page.locator('[data-extra]').first();
	await send(lane, 'hello pia');
	await expect(lane.getByText('hello pia')).toBeVisible();
	await o.page.getByRole('button', { name: 'Open as main chat' }).click();
	await expect(o.page).toHaveURL(/\/channels\/@me\/(?!draft)[^/]+$/);
	const dmUrl = o.page.url();
	await p.page.goto('/channels/@me');
	await p.page.getByRole('button', { name: /Message requests/ }).click();
	await p.page.getByRole('dialog', { name: 'Message requests' }).getByRole('button', { name: 'Accept' }).click();
	await expect(p.page).toHaveURL(dmUrl);
	await expect(timeline(p.page).getByText('hello pia')).toBeVisible();
	await send(p.page, 'hi back');
	await expect(timeline(o.page).getByText('hi back')).toBeVisible();

	// Pia is on the DM home page (no chat, no voice code touched yet): the ring still reaches her.
	await p.page.goto('/channels/@me');
	await expect(p.page).toHaveURL(/\/channels\/@me\/?$/);
	// The first call: Pia is rung and declines. Oscar reads that he is calling her, then that she
	// declined, and is not left in the call alone.
	await o.page.getByRole('button', { name: 'Start a call' }).click();
	await expect(ring(p.page)).toContainText('oscar Test is calling');
	await expect(call(o.page)).toContainText('Calling pia Test...');
	await expect(o.page.getByRole('main').getByRole('status').filter({ hasText: 'Calling pia Test...' })).toBeVisible();
	await expect(o.page.getByText('Voice connected')).toHaveCount(0);
	const declined = p.page.waitForResponse((r) => r.url().endsWith('/call/decline'));
	await ring(p.page).getByRole('button', { name: 'Decline' }).click();
	await expect(ring(p.page)).toHaveCount(0);
	expect((await declined).ok()).toBe(true);
	await expect(o.page.getByText('pia Test declined the call.')).toBeVisible();
	await expect(call(o.page)).toHaveCount(0);
	await expect(timeline(o.page).getByText('Call declined')).toBeVisible();

	// The second call: Pia accepts, both connect. She leaves, and the call ends for Oscar too.
	await o.page.getByRole('button', { name: 'Start a call' }).click();
	await expect(ring(p.page)).toContainText('oscar Test is calling');
	await expect(o.page.getByText('pia Test declined the call.')).toHaveCount(0);
	await ring(p.page).getByRole('button', { name: 'Accept' }).click();
	await expect(ring(p.page)).toHaveCount(0);
	await expect(call(p.page)).toContainText('Voice connected', { timeout: 60_000 });
	await expect(call(o.page)).toContainText('Voice connected', { timeout: 60_000 });
	await call(p.page).getByRole('button', { name: 'Leave call' }).click();
	await expect(o.page.getByText('pia Test left the call.')).toHaveCount(1);
	await expect(call(o.page)).toHaveCount(0);
	await expect(timeline(o.page).getByText('Call, less than a minute')).toBeVisible();
	await expect(composer(p.page)).toBeVisible();

	// The line is there wherever one is when the call ends, once: on the call's own page, and in
	// another chat.
	const line = o.page.getByRole('status').filter({ hasText: 'pia Test declined the call.' });
	const chat = new URL(o.page.url()).pathname;
	for (const path of [`${chat}?call=1`, new URL(home).pathname]) {
		await o.page.getByRole('button', { name: 'Start a call' }).click();
		await expect(ring(p.page)).toContainText('oscar Test is calling');
		await follow(o.page, path);
		await expect(o.page).toHaveURL(new RegExp(`${path.replace('?', '\\?')}$`));
		await ring(p.page).getByRole('button', { name: 'Decline' }).click();
		await expect(line).toBeVisible();
		await expect(line).toHaveCount(1);
		await line.getByRole('button', { name: 'Dismiss' }).click();
		await follow(o.page, chat);
	}
	await o.context.close();
	await p.context.close();
});
