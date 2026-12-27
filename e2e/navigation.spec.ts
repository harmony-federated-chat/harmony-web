// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Threads, forum posts, announcements, lanes, a DM beside a channel, quick search and the back and
// forward buttons, on the real backend (F2g). Frank owns a community; Grace is a member.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { composer, fromCommunityMenu, FRANK, GRACE, device, person, send } from './helpers';

/** The main chat's column (the lanes are beside it). */
const main = (page: Page) => page.locator('.main');
const mainLog = (page: Page) => main(page).getByRole('log');
const mainComposer = (page: Page) => main(page).getByRole('textbox', { name: /^Message/ });
const lane = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const laneComposer = (page: Page, name: string) => lane(page, name).getByRole('textbox', { name: /^(Message|Reply)/ });
const message = (log: ReturnType<typeof mainLog>, text: string) => log.getByRole('article').filter({ hasText: text });
const links = (page: Page) => page.getByRole('group', { name: 'Channels' });

async function createChannel(page: Page, name: string, kind?: 'Announcement' | 'Forum') {
	await fromCommunityMenu(page, 'Create a channel');
	const dialog = page.getByRole('dialog', { name: 'New channel' });
	if (kind) await dialog.getByRole('button', { name: kind, exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(new RegExp('/channels/[^/]+/[^/]+$'));
	await expect(links(page).getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible();
	// The list knows the channel a moment before it opens; what is typed until then goes to the one before.
	await expect(page.getByRole('heading', { name, level: 1, exact: true })).toBeVisible();
}

test('threads, forums, lanes, quick search and history', async ({ browser }) => {
	const f = await device(browser, FRANK);
	await expect(f.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await f.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await f.page.getByLabel('Community name').fill('Lanes');
	await f.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(f.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const generalUrl = f.page.url();
	await f.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await f.page.getByLabel('Invite link').inputValue();
	await f.page.keyboard.press('Escape');
	const g = await device(browser, GRACE);
	await expect(g.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await g.page.goto(invite);
	await g.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(g.page).toHaveURL(generalUrl);

	// --- A thread: started from a message, replied to by both, kept out of the channel.
	await send(f.page, 'let us plan');
	await expect(mainLog(g.page).getByText('let us plan')).toBeVisible();
	await message(mainLog(f.page), 'let us plan').getByRole('button', { name: 'Start thread' }).dispatchEvent('click');
	const start = f.page.getByRole('dialog', { name: 'Start a thread' });
	await start.getByRole('textbox', { name: 'Thread name' }).fill('Plans');
	await start.getByRole('button', { name: 'Start', exact: true }).click();
	await expect(f.page).toHaveURL(/\?thread=/);
	await expect(lane(f.page, 'Threads').getByRole('heading', { name: 'Plans', exact: true })).toBeVisible();
	await laneComposer(f.page, 'Threads').fill('first reply');
	await laneComposer(f.page, 'Threads').press('Enter');
	await expect(lane(f.page, 'Threads').getByText('first reply')).toBeVisible();
	await expect(mainLog(f.page).getByText('first reply')).toHaveCount(0);
	// Grace sees the thread under the message, opens it, answers; Frank sees the answer live.
	const link = main(g.page).getByRole('link', { name: /Plans/ });
	await expect(link).toBeVisible();
	await expect(link).toContainText('1 reply');
	await link.click();
	await expect(lane(g.page, 'Threads').getByText('first reply')).toBeVisible();
	await laneComposer(g.page, 'Threads').fill('second reply');
	await laneComposer(g.page, 'Threads').press('Enter');
	await expect(lane(f.page, 'Threads').getByText('second reply')).toBeVisible();
	await expect(mainLog(g.page).getByText('second reply')).toHaveCount(0);
	// Frank renames it, and the list shows it.
	await lane(f.page, 'Threads').getByRole('button', { name: 'Rename' }).click();
	await lane(f.page, 'Threads').getByRole('textbox', { name: 'Thread name' }).fill('Plans v2');
	await lane(f.page, 'Threads').getByRole('button', { name: 'Save' }).click();
	await expect(lane(f.page, 'Threads').getByRole('heading', { name: 'Plans v2', exact: true })).toBeVisible();
	await expect(main(g.page).getByRole('link', { name: /Plans v2/ })).toBeVisible();
	// Deleting asks first; the thread is gone for both.
	await lane(f.page, 'Threads').getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(f.page.getByRole('dialog', { name: 'Delete this thread?' })).toBeVisible();
	await f.page.getByRole('dialog').getByRole('button', { name: 'Delete thread' }).click();
	await expect(f.page).not.toHaveURL(/thread=/);
	await expect(main(f.page).getByRole('link', { name: /Plans v2/ })).toHaveCount(0);
	await expect(main(g.page).getByRole('link', { name: /Plans v2/ })).toHaveCount(0);

	// --- A forum post, and an announcement channel only the owner may write in.
	await createChannel(f.page, 'ideas', 'Forum');
	await expect(main(f.page).getByText('No posts yet.')).toBeVisible();
	await f.page.getByRole('button', { name: 'New post' }).click();
	const post = f.page.getByRole('dialog', { name: 'New post' });
	await post.getByRole('textbox', { name: 'Title' }).fill('Question');
	await post.getByRole('textbox', { name: 'First message' }).fill('How do we start?');
	await post.getByRole('button', { name: 'Post', exact: true }).click();
	await expect(lane(f.page, 'Threads').getByText('How do we start?')).toBeVisible();
	await links(g.page).getByRole('link', { name: /^ideas/ }).click();
	await main(g.page).getByRole('button', { name: /^Question/ }).click();
	await expect(lane(g.page, 'Threads').getByText('How do we start?')).toBeVisible();
	await expect(main(g.page).getByRole('textbox', { name: /^Message/ })).toHaveCount(0);

	await createChannel(f.page, 'news', 'Announcement');
	await send(f.page, 'big news');
	await links(g.page).getByRole('link', { name: /^news/ }).click();
	await expect(mainLog(g.page).getByText('big news')).toBeVisible();
	await expect(g.page.getByText('Only members with permission to post announcements can write here.')).toBeVisible();
	await expect(mainComposer(g.page)).toHaveCount(0);

	// --- A DM opened from the member list beside the channel; the member list stays rightmost.
	await links(g.page).getByRole('link', { name: /^general/ }).click();
	const members = lane(g.page, 'Members');
	await members.getByRole('button', { name: /^frank\b.*open profile/ }).click();
	await g.page.getByTestId('profile-card').getByRole('button', { name: 'Message' }).click();
	const beside = g.page.locator('[data-extra]').first();
	await expect(beside).toBeVisible();
	await expect(g.page).toHaveURL(generalUrl);
	await beside.getByRole('textbox', { name: /^Message/ }).fill('hello beside');
	await beside.getByRole('textbox', { name: /^Message/ }).press('Enter');
	await expect(beside.getByText('hello beside')).toBeVisible();
	await links(g.page).getByRole('link', { name: /^news/ }).click();
	await expect(g.page.locator('[data-extra]')).toHaveCount(1);
	await expect(g.page.locator('section.lane').last()).toHaveAttribute('aria-label', 'Members');
	// "Open as main chat" swaps the lane with the main chat; the channel moves into the lane.
	await g.page.getByRole('button', { name: 'Open as main chat' }).click();
	await expect(g.page).toHaveURL(/\/channels\/@me\/.+/);
	await expect(main(g.page).getByText('hello beside')).toBeVisible();
	await expect(g.page.locator('[data-extra]').getByText('big news')).toBeVisible();
	await g.page.getByRole('button', { name: 'Open as main chat' }).click();
	await expect(g.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await g.page.locator('section.lane:has([data-extra])').getByRole('button', { name: /^Hide / }).click();
	await expect(g.page.locator('[data-extra]')).toHaveCount(0);

	// --- Quick search: empty it lists the places opened last; typing finds a channel; Enter goes.
	await g.page.keyboard.press('Control+k');
	const search = g.page.getByRole('dialog', { name: 'Search' });
	await expect(search.getByText('Recent')).toBeVisible();
	await search.getByRole('combobox').fill('gener');
	await search.getByRole('combobox').press('Enter');
	await expect(g.page).toHaveURL(generalUrl);

	// --- Back and forward: the app's buttons and the browser's own agree.
	await links(g.page).getByRole('link', { name: /^ideas/ }).click();
	await expect(g.page).not.toHaveURL(generalUrl);
	const ideasUrl = g.page.url();
	await links(g.page).getByRole('link', { name: /^news/ }).click();
	await expect(g.page).not.toHaveURL(ideasUrl);
	const newsUrl = g.page.url();
	await g.page.getByRole('button', { name: 'Back', exact: true }).click();
	await expect(g.page).toHaveURL(ideasUrl);
	await g.page.getByRole('button', { name: 'Back', exact: true }).click();
	await expect(g.page).toHaveURL(generalUrl);
	await g.page.getByRole('button', { name: 'Forward', exact: true }).click();
	await expect(g.page).toHaveURL(ideasUrl);
	await g.page.goBack();
	await expect(g.page).toHaveURL(generalUrl);
	await expect(g.page.getByRole('button', { name: 'Forward', exact: true })).toBeEnabled();
	await g.page.getByRole('button', { name: 'Forward', exact: true }).click();
	await g.page.getByRole('button', { name: 'Forward', exact: true }).click();
	await expect(g.page).toHaveURL(newsUrl);
	await expect(g.page.getByRole('button', { name: 'Forward', exact: true })).toBeDisabled();
});

// On a failure, what every device showed.
test.afterEach(async ({ browser }, info) => {
	if (info.status === info.expectedStatus) return;
	let i = 0;
	for (const context of browser.contexts()) {
		for (const page of context.pages()) {
			const name = `nav-page-${++i}.png`;
			await page.screenshot({ path: info.outputPath(name) }).catch(() => {});
			console.log(`[${name}] ${page.url()}`);
		}
	}
});

test('the frame shows while the lists load, and the open channel is not called missing', async ({ browser }) => {
	const { context, page } = await device(browser, person('zed').id);
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill('Slow');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(composer(page)).toBeVisible();
	const url = page.url();

	// The next start: the server is slow to say which communities there are.
	let release!: () => void;
	const held = new Promise<void>((done) => (release = done));
	await context.route('**/.p2/harmony-chat/v0/communities**', async (route) => {
		await held;
		await route.continue();
	});
	await page.reload();
	await expect(page.getByRole('navigation', { name: 'Communities' })).toBeVisible();
	await expect(page.getByRole('status', { name: 'Loading' }).first()).toBeVisible();
	await expect(page.getByText('This channel does not exist.')).toHaveCount(0);
	expect(page.url()).toBe(url);
	release();
	await expect(composer(page)).toBeVisible();
	await expect(page.getByRole('status', { name: 'Loading' })).toHaveCount(0);
	await context.close();
});
