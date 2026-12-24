// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// One tab of a browser runs the client, on the real backend: two pages of one context.
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { test } from './csp';
import { composer, device, person, send, timeline } from './helpers';

const home = (page: Page) => page.getByRole('heading', { name: 'Direct messages', level: 2 });
const elsewhere = (page: Page) => page.getByRole('heading', { name: 'Harmony was opened somewhere else' });
const useHere = (page: Page) => page.getByRole('button', { name: 'Use it here' });

/** A community of the signed-in page; returns its first channel's path. */
async function community(page: Page, name: string) {
	await expect(home(page)).toBeVisible();
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill(name);
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	return new URL(page.url()).pathname;
}

async function second(context: BrowserContext, path = '/') {
	const page = await context.newPage();
	page.on('pageerror', (e) => console.log(`[page error] ${e.message}`));
	await page.goto(path);
	return page;
}

test('one tab runs the client: it moves, survives a reload and is taken over when frozen', async ({ browser }) => {
	const { context, page: a } = await device(browser, person('tess').id);
	await expect(home(a)).toBeVisible();
	await a.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a.getByLabel('Community name').fill('Tabs');
	await a.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channel = new URL(a.url()).pathname;
	await send(a, 'from the first tab');
	await expect(timeline(a).locator('.msg.pending')).toHaveCount(0);

	// The group is set up: from here on nothing makes it change.
	await a.waitForTimeout(3000);
	let commits = 0;
	let requests = 0;
	context.on('request', (r) => {
		if (r.method() === 'POST' && /\/mls\/groups\/[^/]+\/commits/.test(r.url())) commits++;
	});

	const b = await second(context, channel);
	b.on('request', (r) => void (/\/api\/|\/harmony\//.test(r.url()) && requests++));
	await expect(elsewhere(b)).toBeVisible();
	await expect(useHere(b)).toBeFocused();
	expect(requests, 'a waiting tab loads and connects nothing').toBe(0);

	// A reload of the owner keeps it, also with a tab that waits.
	await a.reload();
	await expect(home(a).or(a.getByRole('log'))).toBeVisible();
	await a.waitForTimeout(5000);
	await expect(elsewhere(a)).toBeHidden();
	await expect(elsewhere(b)).toBeVisible();

	// "Use it here", by keyboard and at phone width.
	await b.setViewportSize({ width: 390, height: 780 });
	await expect(useHere(b)).toBeVisible();
	await useHere(b).press('Enter');
	await expect(timeline(b).getByText('from the first tab')).toBeVisible();
	await expect(elsewhere(a)).toBeVisible();
	await send(b, 'from the second tab');
	await expect(timeline(b).locator('.msg.pending')).toHaveCount(0);
	await b.setViewportSize({ width: 1280, height: 720 });

	// Back again, and what the other tab wrote is there.
	await useHere(a).click();
	await expect(timeline(a).getByText('from the second tab')).toBeVisible();
	await expect(elsewhere(b)).toBeVisible();

	// Two tabs press at the same time: one gets it.
	const c = await second(context, channel);
	await expect(elsewhere(c)).toBeVisible();
	await Promise.all([useHere(b).click(), useHere(c).click()]);
	await expect.poll(async () => (await Promise.all([a, b, c].map((p) => elsewhere(p).isVisible()))).filter((v) => !v).length).toBe(1);
	await a.waitForTimeout(8000);
	const hidden = await Promise.all([a, b, c].map((p) => elsewhere(p).isHidden()));
	expect(hidden.filter(Boolean)).toHaveLength(1);
	const owner = [a, b, c][hidden.indexOf(true)];
	await expect(timeline(owner).getByText('from the second tab')).toBeVisible();
	for (const p of [a, b, c]) if (p !== owner && p !== a) await p.close();
	if (owner !== a) {
		await useHere(a).click();
		await expect(timeline(a).getByText('from the second tab')).toBeVisible();
		if (!owner.isClosed()) await owner.close();
	}

	// A frozen owner is taken over after five seconds.
	const d = await second(context, channel);
	await expect(elsewhere(d)).toBeVisible();
	// Its scripts stop: it answers nothing. (Freezing the page through DevTools does not stop it.)
	const cdp = await context.newCDPSession(a);
	await cdp.send('Debugger.enable');
	await cdp.send('Debugger.pause');
	const asked = Date.now();
	await useHere(d).click();
	await expect(timeline(d).getByText('from the second tab')).toBeVisible();
	expect(Date.now() - asked).toBeGreaterThanOrEqual(4500);
	await send(d, 'after the frozen one');
	await expect(timeline(d).locator('.msg.pending')).toHaveCount(0);
	// Thawed, it knows it lost.
	await cdp.send('Debugger.disable');
	await expect(elsewhere(a)).toBeVisible();

	// The owner closes: the waiting tab starts by itself, with what the owner stored.
	await d.close();
	await expect(timeline(a).getByText('after the frozen one')).toBeVisible();

	expect(commits, 'no commit for moving between tabs').toBe(0);
});

test('of three tabs, "Use it here" starts the one pressed, after a warning about a draft', async ({ browser }) => {
	const { context, page: a } = await device(browser, person('nora').id);
	const channel = await community(a, 'Three tabs');
	const b = await second(context, channel);
	await expect(elsewhere(b)).toBeVisible();
	const c = await second(context, channel);
	await expect(elsewhere(c)).toBeVisible();
	await composer(a).fill('not sent yet');

	await useHere(c).click();
	await expect(c.getByRole('alert')).toContainText('1 unsent draft');
	await c.getByRole('button', { name: 'Cancel' }).click();
	await c.waitForTimeout(7000);
	await expect(composer(a)).toHaveValue('not sent yet');
	await expect(elsewhere(c)).toBeVisible();

	await useHere(c).click();
	await c.getByRole('button', { name: 'Use it here anyway' }).click();
	await expect(composer(c)).toBeVisible();
	await c.waitForTimeout(5000);
	await expect(elsewhere(a)).toBeVisible();
	await expect(elsewhere(b)).toBeVisible();
	await context.close();
});

test('a page left and restored with the back button runs the client again', async ({ browser }) => {
	const { context, page: a } = await device(browser, person('hana').id);
	const channel = await community(a, 'Back button');
	await send(a, 'before leaving');
	await expect(timeline(a).locator('.msg.pending')).toHaveCount(0);
	await a.goto('about:blank');
	await a.goBack();
	await expect(timeline(a).getByText('before leaving')).toBeVisible();
	await expect(elsewhere(a)).toBeHidden();

	// Also when a waiting tab got the client meanwhile: it hands over.
	const b = await second(context, channel);
	await expect(elsewhere(b)).toBeVisible();
	await a.goto('about:blank');
	await expect(timeline(b).getByText('before leaving')).toBeVisible();
	await a.goBack();
	await expect(timeline(a).getByText('before leaving')).toBeVisible();
	await expect(elsewhere(b)).toBeVisible();
	await context.close();
});

test('a call ends for the others when another tab takes over', async ({ browser }) => {
	test.setTimeout(180_000);
	const o = await device(browser, person('omar').id);
	const channel = await community(o.page, 'Tab call');
	await o.page.getByRole('button', { name: 'Create a channel', exact: true }).click();
	const dialog = o.page.getByRole('dialog', { name: 'New channel' });
	await dialog.getByRole('button', { name: 'Voice', exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('lounge');
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	await o.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await o.page.getByLabel('Invite link').inputValue();
	await o.page.keyboard.press('Escape');
	const r = await device(browser, person('rosa').id);
	await expect(home(r.page)).toBeVisible();
	await r.page.goto(invite);
	await r.page.getByRole('button', { name: 'Accept invite' }).click();

	const members = (page: Page) => page.getByRole('list', { name: 'lounge participants' }).getByTestId('voice-member');
	for (const [i, page] of [o.page, r.page].entries()) {
		await page.getByRole('button', { name: 'Join voice channel lounge' }).click();
		await expect(page.getByRole('region', { name: 'Voice call' })).toContainText('Voice connected', { timeout: 60_000 });
		await expect(members(r.page)).toHaveCount(i + 1);
	}

	const other = await second(o.context, channel);
	await useHere(other).click();
	await expect(elsewhere(o.page)).toBeVisible();
	await expect(members(r.page)).toHaveCount(1);
	await o.context.close();
	await r.context.close();
});

test('"Try again" after a failed sign-in loads the page anew', async ({ browser }) => {
	const page = await (await browser.newContext()).newPage();
	await page.goto('/auth/callback?code=none');
	await expect(page.getByRole('heading', { name: 'Sign-in failed' })).toBeVisible();
	await page.getByRole('link', { name: 'Try again' }).click();
	await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});
