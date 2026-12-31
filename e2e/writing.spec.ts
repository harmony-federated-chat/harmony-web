// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Writing and the buttons on messages: where the cursor is, what a refusal looks like, the buttons
// with a mouse, the keyboard and a finger. Wilma has a mouse, Xaver a touch screen.
import { expect, type Locator, type Page } from '@playwright/test';
import { test } from './csp';
import { composer, device, person, send, slow, timeline } from './helpers';

const msg = (page: Page | Locator, text: string) => page.getByRole('article').filter({ hasText: text });
const tool = async (page: Page | Locator, text: string, name: string | RegExp) =>
	msg(page, text).getByRole('button', { name }).dispatchEvent('click');
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Message actions' });
const SHOTS = 'test-results/shots';

/** A finger that stays on `target` for `ms`, moving by `move` on the way (DevTools touch events). */
async function press(page: Page, target: Locator, ms: number, move: [number, number] = [0, 0]) {
	// A list that still scrolls (a reaction came under a message) would put the finger beside it.
	let box = (await target.boundingBox())!;
	for (let still = 0; still < 3; ) {
		await page.waitForTimeout(50);
		const now = (await target.boundingBox())!;
		still = now.y === box.y && now.height === box.height ? still + 1 : 0;
		box = now;
	}
	const at = [box.x + Math.min(box.width / 2, 100), box.y + box.height / 2];
	const cdp = await page.context().newCDPSession(page);
	const point = (x: number, y: number) => [{ x, y, id: 1 }];
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(at[0], at[1]) });
	if (move[0] || move[1]) {
		for (let i = 1; i <= 4; i++) {
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(at[0] + (move[0] * i) / 4, at[1] + (move[1] * i) / 4) });
		}
	}
	await page.waitForTimeout(ms);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await cdp.detach();
}

test('writing, and the buttons on messages', async ({ browser }) => {
	const wilma = await device(browser, person('wilma').id);
	const page = wilma.page;
	const logged: string[] = [];
	page.on('console', (m) => logged.push(m.text()));
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill('Writing');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channelUrl = page.url();
	await page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await page.getByLabel('Invite link').inputValue();
	await page.keyboard.press('Escape');

	const x = await device(browser, person('xaver').id, { hasTouch: true });
	const phone = x.page;
	await expect(phone.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await phone.goto(invite);
	await phone.getByRole('button', { name: 'Accept invite' }).click();
	await expect(phone).toHaveURL(channelUrl);

	// --- U7: on a computer the cursor is in the field of an opened channel; with touch it is not.
	await page.goto(channelUrl);
	await expect.soft(composer(page), 'focus after opening a channel').toBeFocused({ timeout: 5000 });
	await expect(composer(phone)).toBeVisible();
	await phone.waitForTimeout(500);
	await expect.soft(composer(phone), 'no keyboard on a phone').not.toBeFocused();

	await slow(page, 'first of wilma');
	await expect(timeline(phone).getByText('first of wilma')).toBeVisible();
	await slow(phone, 'first of xaver');
	await expect(timeline(page).getByText('first of xaver')).toBeVisible();
	await slow(page, 'second of wilma, a line that is long enough to reach far to the right of the message list, '.repeat(2));

	// --- U27: every button has its name as a tooltip, and the row stands clear of the text.
	const mine = msg(page, 'second of wilma');
	await mine.hover();
	for (const button of await mine.getByRole('toolbar').getByRole('button').all()) {
		const name = (await button.getAttribute('aria-label'))!;
		expect.soft(await button.getAttribute('title'), `tooltip of ${name}`).toContain(name);
	}
	const bar = (await mine.getByRole('toolbar').boundingBox())!;
	const text = (await mine.locator('.text').boundingBox())!;
	expect.soft(bar.y + bar.height, 'the row is above the text').toBeLessThanOrEqual(text.y + 1);
	await page.screenshot({ path: `${SHOTS}/row.png` });

	// --- U8: no pin for those who may not; a refusal reads plainly, above the field, and goes.
	await expect.soft(msg(phone, 'first of wilma').getByRole('button', { name: 'Pin message' }), 'no pin without permission').toHaveCount(0);
	await page.route(/\/pins\//, (route) =>
		route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'MISSING_PERMISSION', message: 'missing permission PIN_MESSAGES' }) })
	);
	await tool(page, 'first of wilma', 'Pin message');
	const toast = page.getByRole('alert').filter({ hasText: /pin/i });
	await expect.soft(toast).toContainText('Only moderators can pin messages here.', { timeout: 5000 });
	await expect.soft(toast).not.toContainText(/PIN|403|permission/);
	const above = (await toast.boundingBox())!;
	const field = (await composer(page).boundingBox())!;
	expect.soft(above.y + above.height, 'the message stands above the field').toBeLessThanOrEqual(field.y);
	await page.screenshot({ path: `${SHOTS}/toast.png` });
	expect.soft(logged.join('\n'), 'the full error is in the console').toMatch(/403.*permission/i);
	await page.mouse.move(5, 5);
	await expect.soft(toast, 'it goes away by itself').toHaveCount(0, { timeout: 20_000 });
	await page.unroute(/\/pins\//);

	// --- U7: the cursor after Reply, Edit, a file and Start thread.
	await page.getByRole('heading', { level: 1 }).click();
	await tool(page, 'first of xaver', 'Reply');
	await expect.soft(composer(page), 'focus after Reply').toBeFocused({ timeout: 3000 });
	await composer(page).press('Escape');
	const choosing = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Attach a file' }).click();
	await (await choosing).setFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('note') });
	await expect.soft(composer(page), 'focus after choosing a file').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('Enter');
	await expect.soft(timeline(page).getByText('note.txt'), 'Enter sends the file').toBeVisible({ timeout: 10_000 });
	await composer(page).evaluate((el) => {
		const data = new DataTransfer();
		data.items.add(new File(['pasted'], 'pasted.txt', { type: 'text/plain' }));
		el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
	});
	await expect.soft(page.getByRole('list', { name: 'Attachments to send' }), 'a pasted file').toContainText('pasted.txt', { timeout: 3000 });
	if (await page.getByRole('button', { name: 'Remove pasted.txt' }).isVisible()) await page.getByRole('button', { name: 'Remove pasted.txt' }).click();
	await tool(page, 'first of xaver', 'Start thread');
	const threadName = page.getByRole('textbox', { name: 'Thread name' });
	await expect.soft(threadName, 'focus in the name of a new thread').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('Escape');

	// --- U31: arrow up in an empty field edits the own last message, Escape goes back.
	await slow(page, 'to be corrected');
	await composer(page).press('ArrowUp');
	const edit = page.getByRole('textbox', { name: 'Edit message' });
	await expect.soft(edit, 'arrow up edits').toBeFocused({ timeout: 3000 });
	await expect.soft(edit).toHaveValue('to be corrected', { timeout: 1000 });
	if (await edit.isVisible()) await edit.press('Escape');
	await expect.soft(composer(page), 'Escape goes back to the field').toBeFocused({ timeout: 3000 });
	await expect.soft(composer(page)).toHaveValue('');
	await composer(page).fill('x');
	await composer(page).press('ArrowUp');
	await expect.soft(edit, 'arrow up in a field with text').toHaveCount(0);
	await composer(page).fill('');

	// --- U20: the list is one stop for Tab; arrows move; typing starts writing.
	const newest = msg(page, 'to be corrected');
	await composer(page).press('Shift+Tab');
	await page.getByRole('heading', { level: 1 }).click();
	await newest.focus().catch(() => {});
	await expect.soft(newest, 'a message takes the focus').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('ArrowUp');
	await expect.soft(msg(page, 'note.txt'), 'arrow up').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('ArrowDown');
	await expect.soft(newest, 'arrow down').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('ArrowRight');
	await expect.soft(newest.getByRole('toolbar').getByRole('button').first(), 'into the buttons').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('Escape');
	await expect.soft(newest, 'and out').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('Enter');
	await expect.soft(newest.getByRole('toolbar').getByRole('button').first(), 'Enter goes in').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('Escape');
	await page.keyboard.press('Tab');
	const stop = await page.evaluate(() => document.activeElement?.closest('[role=log]') !== null);
	expect.soft(stop, 'Tab leaves the message list').toBe(false);
	await expect.soft(composer(page), 'for the text field').toBeFocused({ timeout: 3000 });
	await newest.focus().catch(() => {});
	await page.keyboard.type('hello');
	await expect.soft(composer(page), 'typing starts writing').toHaveValue('hello', { timeout: 3000 });
	await composer(page).fill('');
	// Not while a dialog is open, nor with a shortcut.
	await newest.focus().catch(() => {});
	await page.keyboard.press('Control+b');
	await expect.soft(composer(page)).toHaveValue('');

	// --- a second conversation beside the first: its own field. From a channel, "Message" in a
	// profile opens the chat beside it.
	const members = page.getByRole('complementary', { name: 'Members' });
	if (!(await members.isVisible())) await page.getByRole('button', { name: 'Toggle member list' }).click();
	await members.getByRole('button', { name: new RegExp(`^${person('xaver').name}`) }).click();
	await page.getByRole('button', { name: 'Message', exact: true }).click();
	const lane = page.locator('[data-extra]');
	await expect.soft(composer(lane), 'focus after Message in a profile').toBeFocused({ timeout: 5000 });
	await page.keyboard.type('a word to xaver');
	await page.keyboard.press('Enter');
	await expect(msg(lane, 'a word to xaver')).toBeVisible();
	// Typing without a field goes to the conversation that was clicked last.
	const main = page.locator('.main');
	await msg(lane, 'a word to xaver').locator('.text').click();
	await expect.soft(composer(lane), 'a click on a message leaves the field').not.toBeFocused();
	await page.keyboard.type('here');
	await expect.soft(composer(lane), 'typed after a click in the lane').toHaveValue('here');
	await composer(lane).fill('');
	await main.locator('.text').last().click();
	await page.keyboard.type('there');
	await expect.soft(composer(main), 'typed after a click in the main chat').toHaveValue('there');
	await expect.soft(composer(lane)).toHaveValue('');
	await composer(main).fill('');
	await composer(page.locator('.main')).focus();
	await tool(lane, 'a word to xaver', 'Reply');
	await expect.soft(composer(lane), 'Reply beside goes to that field').toBeFocused({ timeout: 3000 });
	await composer(lane).press('Escape');
	await msg(lane, 'a word to xaver').focus().catch(() => {});
	await page.keyboard.type('side');
	await expect.soft(composer(lane), 'typing beside goes to that field').toHaveValue('side', { timeout: 3000 });
	await composer(lane).fill('');
	await composer(lane).press('ArrowUp');
	await expect.soft(lane.getByRole('textbox', { name: 'Edit message' }), 'arrow up beside').toBeFocused({ timeout: 3000 });
	await page.keyboard.press('Escape');
	// U24: no persona yet, so there is nothing to show this conversation as.
	await page.getByRole('button', { name: 'Open as main chat' }).click();
	await expect(page).toHaveURL(/\/channels\/@me\/(?!draft)[^/]+$/);
	await expect(page.getByRole('button', { name: 'Conversation menu' })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Show as/ })).toHaveCount(0);

	// --- U4: with a finger, a tap does nothing and a long press opens a sheet.
	await phone.setViewportSize({ width: 390, height: 780 });
	const theirs = msg(phone, 'first of wilma').locator('.text');
	await expect(theirs).toBeVisible();
	await theirs.tap();
	await phone.waitForTimeout(300);
	await theirs.tap();
	await expect.soft(sheet(phone)).toHaveCount(0);
	await expect.soft(msg(phone, 'first of wilma').getByRole('list', { name: 'Reactions' }), 'a tap reacts to nothing').toHaveCount(0);
	await expect.soft(msg(phone, 'first of wilma').getByRole('toolbar'), 'a tap shows no buttons').toHaveCSS('opacity', '0');
	await press(phone, theirs, 800, [0, 60]);
	await expect.soft(sheet(phone), 'a scroll is no long press').toHaveCount(0);
	await press(phone, theirs, 800);
	await expect.soft(sheet(phone), 'a long press').toBeVisible({ timeout: 3000 });
	if (await sheet(phone).isVisible()) {
		await expect.soft(msg(phone, 'first of wilma').getByRole('list', { name: 'Reactions' }), 'the finger pressed nothing').toHaveCount(0);
		await expect.soft(sheet(phone).getByRole('button', { name: 'Pin message' }), 'the same permissions').toHaveCount(0);
		await expect.soft(sheet(phone).getByRole('button', { name: 'Edit message' })).toHaveCount(0);
		await expect.soft(sheet(phone).getByRole('button', { name: 'Report message' })).toContainText('Report');
		await phone.screenshot({ path: `${SHOTS}/sheet.png` });
		await phone.keyboard.press('Escape');
		await expect.soft(sheet(phone), 'Escape closes').toHaveCount(0);
		await press(phone, theirs, 800);
		await phone.goBack();
		await expect.soft(sheet(phone), 'Back closes').toHaveCount(0);
		await expect.soft(phone).toHaveURL(channelUrl);
		await press(phone, theirs, 800);
		await phone.touchscreen.tap(195, 40);
		await expect.soft(sheet(phone), 'a tap outside closes').toHaveCount(0);
		await press(phone, theirs, 800);
		await sheet(phone).getByRole('button', { name: 'Reply' }).tap();
		await expect.soft(sheet(phone)).toHaveCount(0);
		await expect.soft(composer(phone), 'focus after Reply on a phone').toBeFocused({ timeout: 3000 });
		await press(phone, theirs, 800);
		await sheet(phone).getByRole('button', { name: /^React with/ }).first().tap();
		await expect.soft(msg(phone, 'first of wilma').getByRole('list', { name: 'Reactions' }), 'a reaction from the sheet').toHaveCount(1);
		await press(phone, msg(phone, 'first of xaver').locator('.text'), 800);
		await sheet(phone).getByRole('button', { name: 'Edit message' }).tap();
		await expect.soft(phone.getByRole('textbox', { name: 'Edit message' }), 'focus after Edit').toBeFocused({ timeout: 3000 });
		await phone.keyboard.press('Escape');
	}
	await wilma.context.close();
	await x.context.close();
});

test('a message sent before the history of its channel has loaded stays', async ({ browser }) => {
	const { page } = await device(browser, person('joan').id);
	await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await page.getByLabel('Community name').fill('Slow history');
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await send(page, 'from before');
	await expect(page.locator('.msg.pending')).toHaveCount(0);

	// The history is held back until the new message has been sent.
	let release = () => {};
	const held = new Promise<void>((r) => (release = r));
	let asked = 0;
	await page.route(/\/channels\/[^/]+\/messages(\?|$)/, async (route) => {
		if (route.request().method() !== 'GET') return route.continue();
		asked++;
		await held;
		await route.continue();
	});
	await page.reload();
	await expect.poll(() => asked).toBeGreaterThan(0);
	await send(page, 'typed early');
	const log = page.getByRole('log');
	await expect(log.getByText('typed early')).toBeVisible();
	await expect(log.getByText('from before')).toHaveCount(0);
	release();
	await expect(log.getByText('from before')).toBeVisible();
	await expect(log.getByText('typed early')).toBeVisible();
	await expect(page.locator('.msg.pending')).toHaveCount(0);
	await expect(log.getByText('typed early')).toHaveCount(1);
});
