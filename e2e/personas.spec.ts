// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Personas on the real backend (F2h): make one, use it in a community and in a DM, change its
// picture, delete it while it is in use (the account shows again). Judy owns the persona; Niaj
// joins her community and sees it there.
import { expect } from '@playwright/test';
import { test } from './csp';
import { JUDY, NIAJ, composer, device, fromCommunityMenu, person, send } from './helpers';

/** An 8x8 PNG, for a picture. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGOwP7gUK2IYWhIABq9pQTis8YIAAAAASUVORK5CYII=', 'base64');

test('a persona: made, shown in a community and a DM, given a picture, deleted while in use', async ({ browser }) => {
	test.setTimeout(240_000);
	const e = await device(browser, JUDY);
	const page = e.page;
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();

	// --- Make it, in Settings, Personas. Its secret is shown once.
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Personas', exact: true }).click();
	await page.getByRole('button', { name: 'New persona' }).click();
	const make = page.getByRole('dialog', { name: 'New persona' });
	await make.getByRole('textbox', { name: /^ID/ }).fill('work');
	await make.getByRole('textbox', { name: /^Display name/ }).fill('Work Judy');
	await make.getByRole('button', { name: 'Create', exact: true }).click();
	const created = page.getByRole('dialog', { name: 'Persona created' });
	await expect(created.getByTestId('persona-secret')).not.toBeEmpty();
	await created.getByRole('button', { name: 'I saved it' }).click();
	await expect(page.getByTestId('persona-work').getByText('Work Judy')).toBeVisible();

	// --- A community made as the persona.
	await page.getByRole('link', { name: /Back to chat/ }).click();
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill('Masks');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	const choose = page.getByRole('dialog', { name: 'Create as' });
	await choose.getByRole('radio', { name: /Work Judy/ }).click();
	await choose.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channelUrl = page.url();
	const members = page.getByRole('complementary', { name: 'Members' });
	if (!(await members.isVisible())) await page.getByRole('button', { name: 'Toggle member list' }).click();
	await expect(members.getByRole('button', { name: /^Work Judy, / })).toBeVisible();
	await send(page, 'hello from the persona');
	const article = page.getByRole('log').getByRole('article').filter({ hasText: 'hello from the persona' });
	await expect(article.getByRole('button', { name: 'Work Judy' })).toBeVisible();

	// --- Niaj joins and sees the persona, not the account.
	await page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await page.getByLabel('Invite link').inputValue();
	await page.keyboard.press('Escape');
	const g = await device(browser, NIAJ);
	await expect(g.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await g.page.goto(invite);
	await g.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(g.page).toHaveURL(channelUrl);
	await expect(g.page.getByRole('log').getByRole('article').filter({ hasText: 'hello from the persona' }).getByRole('button', { name: 'Work Judy' })).toBeVisible();

	// --- Niaj sees nothing of the account's profile: not on the persona's page, not in suggestions.
	await g.page.getByRole('log').getByRole('article').filter({ hasText: 'hello from the persona' }).getByRole('button', { name: 'Work Judy' }).click();
	const theirs = g.page.getByRole('dialog', { name: 'Profile' });
	await expect(theirs.getByRole('heading', { name: 'Work Judy' })).toBeVisible();
	await expect(theirs.getByText('Server:')).toBeVisible();
	await expect(theirs).not.toContainText('judy Test');
	await g.page.keyboard.press('Escape');
	await composer(g.page).fill('@Work');
	await expect(g.page.getByRole('option', { name: /Work Judy/ })).toBeVisible();
	await composer(g.page).fill('');

	// --- A voice channel of the community names the persona in the call, not the account.
	await fromCommunityMenu(page, 'Create a channel');
	const newChannel = page.getByRole('dialog', { name: 'New channel' });
	await newChannel.getByRole('button', { name: 'Voice', exact: true }).click();
	await newChannel.getByRole('textbox', { name: 'Name', exact: true }).fill('lounge');
	await newChannel.getByRole('button', { name: 'Create', exact: true }).click();
	for (const p of [page, g.page]) await p.getByRole('button', { name: 'Join voice channel lounge' }).click();
	const room = g.page.getByTestId('voice-stage');
	await expect(room.getByText('Work Judy', { exact: true }).first()).toBeVisible();
	await expect(room).not.toContainText('judy Test');
	for (const p of [g.page, page]) {
		await p.getByRole('button', { name: 'Leave call' }).first().click();
		await p.goto(channelUrl);
		await expect(composer(p)).toBeVisible();
	}
	if (!(await members.isVisible())) await page.getByRole('button', { name: 'Toggle member list' }).click();

	// --- A DM as the persona: Message in Niaj's profile asks which identity.
	// The new member shows live, without a reload.
	await expect(members.getByRole('button', { name: /open profile$/ }).filter({ hasNotText: 'Work Judy' })).toHaveCount(1);
	if (!(await members.isVisible())) await page.getByRole('button', { name: 'Toggle member list' }).click();
	await members.getByRole('button', { name: /open profile$/ }).filter({ hasNotText: 'Work Judy' }).first().click();
	await page.getByRole('dialog', { name: 'Profile' }).getByRole('button', { name: 'Message' }).click();
	const messageAs = page.getByRole('dialog', { name: 'Message as' });
	await messageAs.getByRole('radio', { name: /Work Judy/ }).click();
	await messageAs.getByRole('button', { name: 'Continue' }).click();
	const lane = page.locator('[data-extra]').first();
	await lane.getByRole('textbox', { name: /^Message/ }).fill('hello dm as work');
	await lane.getByRole('textbox', { name: /^Message/ }).press('Enter');
	await expect(lane.getByText('hello dm as work')).toBeVisible();
	await page.goto('/channels/@me');
	await page.locator('a.dm').first().click();
	await expect(page.getByRole('button', { name: 'Show as: Work Judy' })).toBeVisible();

	// --- A call as the persona rings and shows as the persona.
	await g.page.goto('/channels/@me');
	await g.page.getByRole('button', { name: /Message requests/ }).click();
	const requests = g.page.getByRole('dialog', { name: 'Message requests' });
	await expect(requests).toContainText('Work Judy');
	await expect(requests).not.toContainText('judy Test');
	await requests.getByRole('button', { name: 'Accept' }).click();
	await expect(g.page.locator('a.dm').first()).toContainText('Work Judy');
	await page.getByRole('button', { name: 'Start a call' }).click();
	const ringing = g.page.getByRole('alertdialog', { name: 'Incoming call' });
	await expect(ringing).toContainText('Work Judy is calling');
	await expect(ringing).not.toContainText('judy Test');
	await ringing.getByRole('button', { name: 'Accept' }).click();
	// The call's own view (`?call=1`), reached without a reload, which would leave the call.
	await g.page.evaluate(() => {
		const a = Object.assign(document.createElement('a'), { href: '?call=1' });
		document.body.append(a);
		a.click();
		a.remove();
	});
	const stage = g.page.getByTestId('voice-stage');
	await expect(stage.getByText('Work Judy').first()).toBeVisible();
	await expect(stage).not.toContainText('judy Test');
	await expect(stage.getByRole('img', { name: /judy Test/ })).toHaveCount(0);
	await g.page.getByRole('button', { name: 'Leave call' }).first().click();
	await page.getByRole('button', { name: 'Leave call' }).first().click();

	// --- The DM beside another community: the name there still opens the persona's page.
	await g.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await g.page.getByLabel('Community name').fill('Elsewhere');
	await g.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(g.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await g.page.getByRole('button', { name: /^Add a / }).click();
	await g.page.getByRole('menuitem', { name: 'Work Judy' }).click();
	await g.page.locator('[data-extra]').first().getByRole('article').getByRole('button', { name: 'Work Judy' }).first().click();
	const beside = g.page.getByRole('dialog', { name: 'Profile' });
	await expect(beside.getByRole('heading', { name: 'Work Judy' })).toBeVisible();
	await expect(beside).not.toContainText('judy Test');
	await expect(beside).not.toContainText('Account made on');
	await g.page.keyboard.press('Escape');

	// --- A picture for it.
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Personas', exact: true }).click();
	await page.getByTestId('persona-work').getByRole('button', { name: 'Picture' }).click();
	const pic = page.getByRole('dialog', { name: 'Picture of persona work' });
	await pic.locator('input[type=file]').setInputFiles({ name: 'mask.png', mimeType: 'image/png', buffer: PNG });
	await pic.getByRole('button', { name: 'Use this picture' }).click();
	await expect(pic).toBeHidden();
	await expect(page.getByTestId('persona-work').locator('img')).toBeVisible();

	// --- And a banner, which the persona's page shows to others.
	await page.getByTestId('persona-work').getByRole('button', { name: 'Banner' }).click();
	const banner = page.getByRole('dialog', { name: 'Banner of persona work' });
	await banner.locator('input[type=file]').setInputFiles({ name: 'sky.png', mimeType: 'image/png', buffer: PNG });
	await banner.getByRole('button', { name: /^Use this/ }).click();
	await expect(banner).toBeHidden();
	await expect(async () => {
		await g.page.goto(channelUrl);
		await g.page.getByRole('log').getByRole('article').filter({ hasText: 'hello from the persona' }).getByRole('button', { name: 'Work Judy' }).click();
		await expect(g.page.getByRole('dialog', { name: 'Profile' }).getByRole('img', { name: 'Banner' })).toBeVisible({ timeout: 5_000 });
	}).toPass({ timeout: 60_000 });

	// --- Deleting it while it is in use: the account shows again, at once and after a reload.
	await page.getByTestId('persona-work').getByRole('button', { name: 'Delete' }).click();
	await page.getByRole('dialog', { name: 'Delete this persona?' }).getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page.getByTestId('persona-work')).toHaveCount(0);
	await page.getByRole('link', { name: /Back to chat/ }).click();
	await page.locator('a.dm').first().click();
	await expect(page.getByRole('button', { name: 'Conversation menu' })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Show as/ })).toHaveCount(0);
	await page.goto(channelUrl);
	await expect(page.getByRole('complementary', { name: 'Members' }).getByRole('button', { name: /^Work Judy, / })).toHaveCount(0);
	await expect(page.getByRole('log').getByRole('article').filter({ hasText: 'hello from the persona' }).getByRole('button', { name: 'Work Judy' })).toHaveCount(0);
	await page.goto('/channels/@me');
	await page.locator('a.dm').first().click();
	await expect(page.getByRole('button', { name: 'Conversation menu' })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Show as/ })).toHaveCount(0);
});

test('a message request with a persona asks for no profile of its sender', async ({ browser }) => {
	test.setTimeout(240_000);
	const lou = await device(browser, person('lou').id);
	await expect(lou.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const asked: string[] = [];
	lou.page.on('request', (r) => {
		const url = decodeURIComponent(r.url());
		if (url.includes('/actors/kim@')) asked.push(url);
	});

	const { page } = await device(browser, person('kim').id);
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Personas', exact: true }).click();
	await page.getByRole('button', { name: 'New persona' }).click();
	const make = page.getByRole('dialog', { name: 'New persona' });
	await make.getByRole('textbox', { name: /^ID/ }).fill('night');
	await make.getByRole('textbox', { name: /^Display name/ }).fill('Night Kim');
	await make.getByRole('button', { name: 'Create', exact: true }).click();
	await page.getByRole('dialog', { name: 'Persona created' }).getByRole('button', { name: 'I saved it' }).click();
	await page.getByRole('link', { name: /Back to chat/ }).click();
	await page.getByRole('button', { name: 'Write to somebody' }).first().click();
	const write = page.getByRole('dialog', { name: 'Write to somebody' });
	await write.getByLabel('Address').fill('lou@localhost');
	await write.getByLabel('Address').press('Enter');
	const messageAs = page.getByRole('dialog', { name: 'Message as' });
	await messageAs.getByRole('radio', { name: /Night Kim/ }).click();
	await messageAs.getByRole('button', { name: 'Continue' }).click();
	await send(page, 'hello from the night');

	await lou.page.getByRole('button', { name: /Message requests/ }).click();
	const requests = lou.page.getByRole('dialog', { name: 'Message requests' });
	await expect(requests).toContainText('Night Kim');
	// A picture would be asked for as soon as its place is drawn.
	await lou.page.waitForTimeout(1500);
	expect(asked).toEqual([]);
});
