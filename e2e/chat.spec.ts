// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The web app on the real backend in Chromium, against the local stack of scripts/e2e.sh, one test
// per subject, each with users of its own, so that they run side by side and one failure does not
// hide the rest: sign-in through Pocket ID, first-device enrolment, a second device approved from
// the first with the same comparison code (step-up in a popup), live messages in a channel and a
// DM, a reload that keeps the session; new devices restored from the key backup with a recovery
// code and a passkey (PRF) made in the settings, sessions and revoking, a sign-in with a code from
// another device and the data export; messaging (unread badge, edit, a reaction, an attachment
// round trip, a pin, delete, a jump); markdown, custom emoji and stickers; the profile card, bio,
// avatar and status seen by the other user; community management; moderation; read receipts,
// muting, pinned channels and the rail; message requests and personal invite links. Not covered
// headless: the sign-in with a one-time link (it needs Pocket ID's own page to mint and open the
// link) and deleting the account (it would destroy the test user).
//
// In the tests after the first, "Alice" and "Bob" in names are roles; the users are others.
import { readFile } from 'node:fs/promises';
import { expect, type Browser, type Page } from '@playwright/test';
import { test } from './csp';
import { fromCommunityMenu, openCommunityMenu, ALICE, ALICE_NAME, BOB, BOB_NAME, CAROL, DAVE, ERIN, apiKey, authenticator, composer, device, idpPasskey, person, pocketId, room, send, slow, stepUp, timeline } from './helpers';

test.describe.configure({ mode: 'parallel' });

/** An 8x8 PNG, for an avatar. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGOwP7gUK2IYWhIABq9pQTis8YIAAAAASUVORK5CYII=', 'base64');

/** The extra chat lane (another conversation beside the main chat). */
const extraLane = (page: Page) => page.locator('[data-extra]').first();

/** "Open as main chat" beside swaps it with the main chat; the lane that now shows the old one is closed.
 * Returns the address of the new main chat. */
async function makeMainAndClose(page: Page): Promise<string> {
	await page.getByRole('button', { name: 'Open as main chat' }).click();
	await expect(page).toHaveURL(/\/channels\/@me\/(?!draft)[^/]+$/);
	const url = page.url();
	await page.locator('section.lane:has([data-extra])').getByRole('button', { name: /^Hide / }).click();
	await expect(page.locator('[data-extra]')).toHaveCount(0);
	return url;
}

/** A message in the timeline. */
const msg = (page: Page, text: string) => timeline(page).getByRole('article').filter({ hasText: text });

/** A button of a message's toolbar. */
const tool = async (page: Page, text: string, name: string | RegExp) => {
	// The toolbar shows on hover and sits over the message above; a plain click would lose the hover.
	await msg(page, text).getByRole('button', { name }).dispatchEvent('click');
};

/** The next save of an entry of the user's spaces (rail folders, pinned channels) with `content`. */
const spaceSaved = (page: Page, content: string) =>
	page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/me/spaces/') && (r.request().postData() ?? '').includes(content) && r.ok());

/** Alice signs in and makes the community "E2E"; Bob signs in and joins it with an invite. */
async function community(browser: Browser, alice: string, bob: string) {
	const a1 = await device(browser, alice);
	await expect(a1.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await a1.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a1.page.getByLabel('Community name').fill('E2E');
	await a1.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a1.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channelUrl = a1.page.url();
	await a1.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a1.page.getByLabel('Invite link').inputValue();
	await a1.page.keyboard.press('Escape');
	const b = await device(browser, bob);
	await expect(b.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await b.page.goto(invite);
	await b.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(b.page).toHaveURL(channelUrl);
	// A message each way: Bob's device has the channel's keys before the test goes on.
	await send(a1.page, 'welcome');
	await expect(timeline(b.page).getByText('welcome')).toBeVisible();
	await send(b.page, 'thanks');
	await expect(timeline(a1.page).getByText('thanks')).toBeVisible();
	return { a1, b, invite, channelUrl };
}

/** Alice (in the community) writes to Bob, who accepts the request; both end up in the DM. What
 * the request shows is the first test's to check. */
async function startDm(a: Page, b: Page, bobName: string) {
	const members = a.getByRole('complementary', { name: 'Members' });
	if (!(await members.isVisible())) await a.getByRole('button', { name: 'Toggle member list' }).click();
	await members.getByRole('button', { name: new RegExp(`^${bobName}, .*open profile`) }).click();
	await a.getByTestId('profile-card').getByRole('button', { name: 'Message' }).click();
	await send(extraLane(a), 'first words');
	await expect(extraLane(a).getByText('first words')).toBeVisible();
	const dmUrl = await makeMainAndClose(a);
	await b.goto('/channels/@me');
	await b.getByRole('button', { name: /Message requests/ }).click();
	await b.getByRole('dialog', { name: 'Message requests' }).getByRole('button', { name: 'Accept' }).click();
	await expect(b).toHaveURL(dmUrl);
	await send(b, 'first answer');
	await expect(timeline(a).getByText('first answer')).toBeVisible();
	return { dmUrl, bDm: b.url() };
}

/** Alice makes the role "Helpers", which may manage channels, and gives it to Bob. */
async function helpersRole(a: Page, b: Page, bobName: string) {
	// A role with a permission that changes what Bob can do: with "Manage channels" he gets the buttons.
	await fromCommunityMenu(a, 'Community settings');
	const mod = a.getByRole('dialog', { name: 'Community settings' });
	await mod.getByRole('button', { name: 'Roles', exact: true }).click();
	await mod.getByLabel('New role name').fill('Helpers');
	await mod.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(mod.getByText('Role made. Choose what it allows, then save.')).toBeVisible();
	// Every role starts at the same left edge as the field below, and the field's focus ring (4 px) isn't cut off.
	const field = mod.getByLabel('New role name');
	const left = (await field.boundingBox())!.x;
	for (const role of [/^@everyone/, /^Helpers/])
		expect(Math.abs((await mod.getByRole('button', { name: role }).boundingBox())!.x - left)).toBeLessThan(2);
	const edge = await field.evaluate((el) => {
		let p = el.parentElement!;
		while (getComputedStyle(p).overflowX === 'visible') p = p.parentElement!;
		return p.getBoundingClientRect().left;
	});
	expect(left - edge).toBeGreaterThanOrEqual(4);
	await mod.getByRole('checkbox', { name: /^Manage channels/ }).check();
	await mod.getByLabel('Colour', { exact: true }).fill('#5a8dee');
	await mod.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(mod.getByText('Saved.')).toBeVisible();
	await a.keyboard.press('Escape');
	// Assign it to Bob on his profile.
	const aliceList = a.getByRole('complementary', { name: 'Members' });
	if (!(await aliceList.isVisible())) await a.getByRole('button', { name: 'Toggle member list' }).click();
	await aliceList.getByRole('button', { name: new RegExp(`^${bobName}, .*open profile`) }).click();
	await a.getByRole('button', { name: 'Add role' }).click();
	await a.getByRole('menuitem', { name: 'Helpers' }).click();
	await expect(a.getByRole('button', { name: 'Remove Helpers' })).toBeVisible();
	await a.keyboard.press('Escape');
	await openCommunityMenu(b);
	await expect(b.getByRole('menuitem', { name: 'Create a channel' })).toBeVisible();
	await b.keyboard.press('Escape');
}

test('sign-in, a second device, and live messages in a channel and a DM', async ({ browser }) => {
	// Alice's first device enrols and is approved by itself.
	const a1 = await device(browser, ALICE);
	// The check after each test means something: the app is served with a policy.
	expect((await a1.page.request.get('/')).headers()['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval'");
	await expect(a1.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await expect(a1.page).toHaveURL(/\/channels\/@me$/);
	// The user bar names Alice by her profile's display name, not by her address.
	await expect(a1.page.locator('button.name', { hasText: ALICE_NAME })).toBeVisible();

	// A community with a channel; Bob joins with an invite.
	await a1.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a1.page.getByLabel('Community name').fill('E2E');
	await a1.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a1.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channelUrl = a1.page.url();
	await a1.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a1.page.getByLabel('Invite link').inputValue();
	expect(invite).toMatch(/\/invite\/.+/);
	await a1.page.keyboard.press('Escape');

	const b = await device(browser, BOB);
	await expect(b.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	// Bob follows the invite link: a full page load of it opens the app.
	await b.page.goto(invite);
	await expect(b.page.getByRole('heading', { name: 'E2E', exact: true })).toBeVisible();
	await b.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(b.page).toHaveURL(channelUrl);

	// Messages in the channel, both ways, live.
	await send(a1.page, 'hello channel');
	await expect(timeline(b.page).getByText('hello channel')).toBeVisible();
	await send(b.page, 'hi from bob');
	await expect(timeline(a1.page).getByText('hi from bob')).toBeVisible();

	// Presence at start: Alice loads the page afresh, and Bob shows as online without changing anything.
	await a1.page.reload();
	await expect(composer(a1.page)).toBeVisible();
	const aliceMembers = a1.page.getByRole('complementary', { name: 'Members' });
	if (!(await aliceMembers.isVisible())) await a1.page.getByRole('button', { name: 'Toggle member list' }).click();
	await expect(aliceMembers.getByRole('button', { name: new RegExp(`^${BOB_NAME}, Online`) })).toBeVisible();
	// Alice herself is in the list under her profile name too.
	await expect(aliceMembers.getByRole('button', { name: new RegExp(`^${ALICE_NAME}, `) })).toBeVisible();

	// A mention is sent as a mention: with Alice looking at her DMs, the community shows a mention
	// badge (from the server's read state, so the message carried `<@alice>`, not just text).
	await a1.page.goto('/channels/@me');
	await expect(a1.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	// A typed prefix finds Alice, and Enter completes the name.
	await composer(b.page).fill(`hey @${ALICE_NAME.slice(0, 3)}`);
	await expect(b.page.getByRole('listbox', { name: 'Mention suggestions' }).getByRole('option', { name: `@${ALICE_NAME}` })).toBeVisible();
	await composer(b.page).press('Enter');
	await expect(composer(b.page)).toHaveValue(`hey @${ALICE_NAME} `);
	await composer(b.page).press('Enter');
	await expect(timeline(b.page).locator('.chip', { hasText: `@${ALICE_NAME}` }).last()).toBeVisible();
	await expect(a1.page.getByTitle('E2E').locator('.badge')).toHaveText('1');
	await a1.page.goto(channelUrl);
	await expect(timeline(a1.page).locator('.chip', { hasText: `@${ALICE_NAME}` }).last()).toBeVisible();

	// Alice's second device waits for approval; the first compares codes and approves it.
	const a2 = await device(browser, ALICE);
	await expect(a2.page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible();
	const notice = a1.page.getByRole('region', { name: 'New sign-ins' });
	await notice.getByRole('button', { name: 'Approve', exact: true }).click();
	const shown = notice.getByLabel('Comparison code');
	await expect(shown).toBeVisible();
	const code = await shown.getAttribute('data-code');
	expect(code).toMatch(/^\d{6}$/);
	await expect(a2.page.getByLabel('Comparison code')).toHaveAttribute('data-code', code!);

	// Approving is a sensitive action: Alice confirms at Pocket ID with a passkey, which she
	// registers there first (the test users signed in with one-time tokens).
	const passkeys = await idpPasskey(a1.context);
	// Approving is a sensitive action: Alice confirms at Pocket ID in a popup.
	const popupPromise = a1.page.waitForEvent('popup');
	await notice.getByRole('button', { name: 'It matches, approve' }).click();
	const popup = await popupPromise;
	await expect(a1.page.getByText('Confirm in the window that just opened.')).toBeVisible();
	await popup.waitForLoadState();
	// The step-up asks for a fresh sign-in (prompt=login, max_age=0): Alice's passkey.
	const popupKey = await authenticator(popup);
	for (const credential of passkeys) {
		await popupKey.cdp.send('WebAuthn.addCredential', { authenticatorId: popupKey.authenticatorId, credential });
	}
	const closed = popup.waitForEvent('close', { timeout: 60_000 });
	await popup.getByRole('button', { name: 'Sign in', exact: true }).click();
	await popup.waitForTimeout(5000).catch(() => {});
	if (!popup.isClosed()) {
		console.log(`[step-up] ${popup.url()}`);
		console.log((await popup.locator('body').innerText()).slice(0, 500));
	}
	await closed;

	await expect(a2.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await a2.page.goto(channelUrl);
	await send(b.page, 'after the approval');
	await expect(timeline(a2.page).getByText('after the approval')).toBeVisible();

	// A DM: Alice opens it from the member list; Bob accepts the request; both write.
	await a1.page.goto(channelUrl);
	await expect(composer(a1.page)).toBeVisible();
	const members = a1.page.getByRole('complementary', { name: 'Members' });
	if (!(await members.isVisible())) await a1.page.getByRole('button', { name: 'Toggle member list' }).click();
	await members.getByRole('button', { name: new RegExp(`^${BOB_NAME}, .*open profile`) }).click();
	// The profile card: Bob's name, what Alice and he share, and Message.
	const profile = a1.page.getByTestId('profile-card');
	await expect(profile.getByRole('heading', { name: BOB_NAME })).toBeVisible();
	await expect(profile.getByText('1 in common')).toBeVisible();
	await expect(profile.getByText('Account made ')).toBeVisible();
	await profile.getByRole('button', { name: 'Message' }).click();
	// Someone new: a draft until the first message, which starts it as a message request. Opened from
	// a channel, it opens beside it, in a lane (the channel stays the main chat).
	await expect(extraLane(a1.page)).toBeVisible();
	await expect(a1.page).toHaveURL(channelUrl);
	await send(extraLane(a1.page), 'hello dm');
	await expect(extraLane(a1.page).getByText('hello dm')).toBeVisible();
	const dmUrl = await makeMainAndClose(a1.page);
	await b.page.goto('/channels/@me');
	await b.page.getByRole('button', { name: /Message requests/ }).click();
	const requests = b.page.getByRole('dialog', { name: 'Message requests' });
	await expect(requests.getByText('hello dm')).toBeVisible();
	await expect(requests.getByText('Unverified until you accept')).toBeVisible();
	await requests.getByRole('button', { name: 'Accept' }).click();
	await expect(b.page).toHaveURL(dmUrl);
	await expect(timeline(b.page).getByText('hello dm')).toBeVisible();
	await send(b.page, 'hi back');
	await expect(timeline(a1.page).getByText('hi back')).toBeVisible();

	// A reload keeps the session, and the history is there again.
	await a1.page.reload();
	await expect(timeline(a1.page).getByText('hi back')).toBeVisible();
	await expect(timeline(a1.page).getByText('hello dm')).toBeVisible();
	await a1.page.goto(channelUrl);
	await expect(timeline(a1.page).getByText('hi from bob')).toBeVisible();
});

test('key backup and restore, sessions, a sign-in with a code, and the data export', async ({ browser }) => {
	const [{ id: ALICE, name: ALICE_NAME }, { id: BOB, name: BOB_NAME }] = [person('amy'), person('ben')];
	const { a1, b, channelUrl } = await community(browser, ALICE, BOB);
	await send(b.page, 'hi from bob');
	await expect(timeline(a1.page).getByText('hi from bob')).toBeVisible();
	const passkeys = await idpPasskey(a1.context);

	// Key backup: Alice adds a passkey (PRF, on a virtual authenticator) and a recovery code in
	// the settings.
	await a1.page.goto('/settings');
	await a1.page.getByRole('button', { name: 'Security', exact: true }).click();
	await authenticator(a1.page);
	await a1.page.getByRole('button', { name: 'Add a passkey' }).click();
	await expect(a1.page.getByText('Passkey added.')).toBeVisible();
	await expect(a1.page.getByRole('listitem').filter({ hasText: 'Passkey' })).toBeVisible();
	await a1.page.getByRole('button', { name: 'Create a recovery code' }).click();
	const recovery = (await a1.page.getByTestId('recovery-code').innerText()).trim();
	expect(recovery.length).toBeGreaterThan(10);
	await a1.page.getByRole('button', { name: 'I saved it' }).click();

	// A third device, a new browser, restores with the recovery code and reads a message sent
	// before it existed.
	const a3 = await device(browser, ALICE);
	await expect(a3.page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible();
	await a3.page.getByLabel('Recovery code').fill(recovery);
	await a3.page.getByRole('button', { name: 'Use recovery code' }).click();
	await expect(a3.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await a3.page.goto(channelUrl);
	await expect(timeline(a3.page).getByText('hi from bob')).toBeVisible();

	// The passkey: the first device's browser loses the app's data (it is a new device to the
	// server) but keeps its authenticator, and restores with the passkey. A passkey cannot be
	// moved to another page's virtual authenticator with its PRF: the DevTools protocol's
	// WebAuthn.Credential has no field for the credential's hmac-secret.
	await a1.page.goto('about:blank');
	const cdp = await a1.context.newCDPSession(a1.page);
	await cdp.send('Storage.clearDataForOrigin', {
		origin: new URL(channelUrl).origin,
		storageTypes: 'indexeddb,local_storage,session_storage,cache_storage,service_workers'
	});
	await a1.page.goto('/');
	await a1.page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(a1.page.getByRole('heading', { name: 'Waiting for approval' })).toBeVisible();
	await a1.page.getByRole('button', { name: 'Use a passkey' }).click();
	await expect(a1.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await a1.page.goto(channelUrl);
	await expect(timeline(a1.page).getByText('hi from bob')).toBeVisible();

	// --- account, devices, profile and status (F2c)
	// Sessions: this device and the others; one other session is revoked.
	await a1.page.goto('/settings');
	await a1.page.getByRole('button', { name: 'Sessions' }).click();
	await expect(a1.page.getByText('This device', { exact: true })).toBeVisible();
	const revokes = a1.page.getByRole('button', { name: /^Sign out (?!all)/ });
	await expect(revokes.first()).toBeVisible();
	const others = await revokes.count();
	expect(others).toBeGreaterThanOrEqual(2);
	await revokes.first().click();
	await a1.page.getByRole('button', { name: 'Yes, just sign it out' }).click();
	await expect(revokes).toHaveCount(others - 1);

	// Show a code to approve on my other device: a new browser shows a code, Alice approves it.
	const a4context = await browser.newContext();
	const a4 = await a4context.newPage();
	await a4.goto('/login');
	await a4.getByRole('button', { name: 'Show a code to approve on my other device' }).click();
	const userCode = (await a4.getByLabel('Sign-in code').innerText()).trim();
	expect(userCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
	await a1.page.goto('/settings');
	await a1.page.getByRole('button', { name: 'Approve a sign-in' }).click();
	await a1.page.getByLabel('Sign-in code').fill(userCode);
	await a1.page.getByRole('button', { name: 'Look at the code' }).click();
	await expect(a1.page.getByText('A device asks to sign in to your account')).toBeVisible();
	await stepUp(a1.page, passkeys, () => a1.page.getByRole('button', { name: 'Approve', exact: true }).click());
	await expect(a1.page.getByText('Approved. The other device is signing in.')).toBeVisible();
	await expect(a4).toHaveURL(/\/channels\//, { timeout: 60_000 });
	await a4context.close();

	// Export my data (a sensitive action): the archive is downloaded.
	await a1.page.getByRole('button', { name: 'Account', exact: true }).click();
	const exported = a1.page.waitForEvent('download', { timeout: 60_000 });
	await stepUp(a1.page, passkeys, () => a1.page.getByRole('button', { name: 'Export my data' }).click());
	expect((await exported).suggestedFilename()).toMatch(/export/i);
	// Deleting the account would end this test's user, so it is only armed (the second click asks again).
	await a1.page.getByRole('button', { name: 'Delete my account' }).click();
	await expect(a1.page.getByRole('button', { name: 'Really delete my account?' })).toBeVisible();
});

test('messaging in a DM: unread, edit, a reaction, an attachment, a pin, delete and a jump', async ({ browser }) => {
	const [{ id: ALICE, name: ALICE_NAME }, { id: BOB, name: BOB_NAME }] = [person('cleo'), person('dan')];
	const { a1, b, channelUrl } = await community(browser, ALICE, BOB);
	const { dmUrl } = await startDm(a1.page, b.page, BOB_NAME);

	// Messaging, in the DM: unread badge, edit, a reaction, an attachment round trip, a pin,
	// delete (asked, and Shift skips), and a jump to a message beyond the loaded page.
	// Bob is on the channel page; Alice writes in the DM: it shows as unread there.
	await b.page.goto(channelUrl);
	await expect(composer(b.page)).toBeVisible();
	await a1.page.goto(dmUrl);
	await expect(composer(a1.page)).toBeVisible();
	await slow(a1.page, 'unread ping');
	await expect(b.page.getByRole('link', { name: /Direct messages/ }).locator('.badge')).toBeVisible();
	await b.page.getByRole('link', { name: /Direct messages/ }).click();
	await b.page.getByRole('link', { name: /, 1 unread/ }).click();
	await expect(timeline(b.page).getByText('unread ping')).toBeVisible();
	await expect(b.page.getByRole('link', { name: /Direct messages/ }).locator('.badge')).toHaveCount(0);

	// Edit.
	await slow(a1.page, 'to edit');
	await tool(a1.page, 'to edit', 'Edit message');
	await a1.page.getByRole('textbox', { name: 'Edit message' }).fill('was edited');
	await a1.page.getByRole('textbox', { name: 'Edit message' }).press('Enter');
	await expect(timeline(b.page).getByText('was edited')).toBeVisible();
	await expect(msg(b.page, 'was edited').getByText('(edited)')).toBeVisible();

	// A reaction, and who reacted.
	await tool(b.page, 'was edited', 'Add reaction');
	await b.page.getByRole('searchbox', { name: 'Search emoji' }).fill('tada');
	await b.page.getByRole('dialog', { name: 'Reaction picker' }).getByRole('button', { name: 'party', exact: true }).click();
	await expect(msg(a1.page, 'was edited').getByRole('button', { name: /🎉 1/ })).toBeVisible();
	await msg(a1.page, 'was edited').getByRole('button', { name: /🎉 1/ }).hover();
	await expect(msg(a1.page, 'was edited').getByRole('button', { name: /🎉 1/ })).toHaveAttribute('title', new RegExp(BOB_NAME.split(' ')[0], 'i'));

	// An attachment round trip: Alice sends a file, Bob downloads it.
	await a1.page.locator('input[type=file]').setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('round trip bytes') });
	await slow(a1.page, 'a file');
	await expect(msg(b.page, 'a file').getByText('note.txt')).toBeVisible();
	const download = b.page.waitForEvent('download');
	await msg(b.page, 'a file').getByRole('button', { name: 'Save' }).click();
	const saved = await download;
	expect(saved.suggestedFilename()).toBe('note.txt');
	expect((await readFile(await saved.path())).toString()).toBe('round trip bytes');

	// A pin, seen on both sides, and in the panel.
	await slow(a1.page, 'to pin');
	await tool(a1.page, 'to pin', 'Pin message');
	await expect(msg(a1.page, 'to pin').getByLabel('Pinned')).toBeVisible();
	// Bob has no live event for it: the panel lists the pins when it opens.
	await b.page.getByRole('button', { name: 'Pinned messages' }).click();
	await expect(b.page.getByRole('complementary', { name: 'Pinned messages' }).getByText('to pin')).toBeVisible();
	await b.page.getByRole('button', { name: 'Hide Pinned messages' }).click();

	// Delete: asked first; Shift skips the question.
	await slow(a1.page, 'to delete');
	await tool(a1.page, 'to delete', 'Delete message');
	await a1.page.getByRole('dialog', { name: 'Delete message?' }).getByRole('button', { name: 'Delete' }).click();
	await expect(msg(b.page, 'to delete')).toHaveCount(0);
	await slow(a1.page, 'to delete fast');
	await msg(a1.page, 'to delete fast').getByRole('button', { name: 'Delete message' }).dispatchEvent('click', { shiftKey: true });
	await expect(msg(a1.page, 'to delete fast')).toHaveCount(0);
	await expect(a1.page.getByRole('dialog', { name: 'Delete message?' })).toHaveCount(0);

	// Jump: the pinned message is older than the loaded page after a flood; the pins panel loads
	// the page around it.
	// Both write in turn: the server allows each of them five in five seconds.
	for (let i = 0; i < 45; i++) await slow(i % 2 ? b.page : a1.page, `flood ${i}`);
	await expect(timeline(a1.page).getByText('flood 44')).toBeVisible();
	await a1.page.reload();
	await expect(timeline(a1.page).getByText('flood 44')).toBeVisible();
	await expect(timeline(a1.page).getByText('to pin', { exact: true })).toHaveCount(0);
	await a1.page.getByRole('button', { name: 'Pinned messages' }).click();
	await a1.page.getByRole('complementary', { name: 'Pinned messages' }).getByRole('button', { name: /Jump|Alice|E2E/ }).first().click();
	await expect(timeline(a1.page).getByText('to pin', { exact: true })).toBeVisible();
});

test('markdown, code colouring, custom emoji and stickers', async ({ browser }) => {
	const [{ id: ALICE, name: ALICE_NAME }, { id: BOB, name: BOB_NAME }] = [person('eva'), person('finn')];
	const { a1, b, channelUrl } = await community(browser, ALICE, BOB);

	// Markdown, a reaction picked by search, a custom emoji and a sticker.
	// Code colouring: the highlighter module is not fetched until a code block with a language is shown.
	const fetched: string[] = [];
	b.page.on('request', (r) => {
		if (r.url().includes('harmony_highlight_wasm')) fetched.push(r.url());
	});
	await a1.page.goto(channelUrl);
	await b.page.goto(channelUrl);
	await expect(composer(a1.page)).toBeVisible();
	await expect(composer(b.page)).toBeVisible();
	await slow(a1.page, '**bold words** and `some code`');
	await expect(msg(b.page, 'bold words').locator('strong')).toHaveText('bold words');
	await expect(msg(b.page, 'bold words').locator('code.inline')).toHaveText('some code');
	// No highlighter module on a page without a code block.
	expect(fetched).toEqual([]);
	await slow(a1.page, '```rust\nfn main() {\n    let x = 1;\n}\n```');
	const block = msg(b.page, 'let x = 1;');
	await expect(block.locator('pre code')).toContainText('fn main()');
	await expect.poll(() => block.locator('pre code span[style*="color"]').count()).toBeGreaterThan(0);
	expect(fetched.some((u) => u.endsWith('.wasm'))).toBe(true);
	await tool(b.page, 'bold words', 'Add reaction');
	await b.page.getByRole('searchbox', { name: 'Search emoji' }).fill('rocket');
	await b.page.getByRole('dialog', { name: 'Reaction picker' }).getByRole('button', { name: 'rocket', exact: true }).click();
	await expect(msg(a1.page, 'bold words').getByRole('button', { name: /🚀 1/ })).toBeVisible();
	// Alice uploads a custom emoji and a sticker, then uses them; Bob sees pictures.
	await fromCommunityMenu(a1.page, 'Community settings');
	const expr = a1.page.getByRole('dialog', { name: 'Community settings' });
	await expr.getByRole('button', { name: 'Emoji & stickers', exact: true }).click();
	await expr.locator('input[type=file]').setInputFiles({ name: 'blob.png', mimeType: 'image/png', buffer: PNG });
	await expect(expr.getByLabel('Name', { exact: true })).toHaveValue('blob');
	await expr.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(expr.getByText('Added :blob:')).toBeVisible();
	await expr.getByRole('button', { name: 'Stickers (0)' }).click();
	await expr.locator('input[type=file]').setInputFiles({ name: 'hello.png', mimeType: 'image/png', buffer: PNG });
	await expr.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(expr.getByText('Added the sticker hello')).toBeVisible();
	await expr.getByRole('button', { name: 'Close' }).click();
	await slow(a1.page, 'look :blob: here');
	await expect(msg(b.page, 'look').locator('img[alt=":blob:"]')).toBeVisible();
	// The sticker and the two messages after it are sent without `slow`.
	await room(a1.page, 3);
	await a1.page.getByRole('button', { name: 'Emoji and stickers', exact: true }).last().click();
	await a1.page.getByRole('button', { name: 'Stickers', exact: true }).click();
	await a1.page.getByRole('button', { name: /hello/ }).click();
	await expect(timeline(b.page).locator('.sticker img[alt="hello"]')).toBeVisible();
	// `:name` autocomplete: Enter picks the custom emoji, a click picks a built-in one.
	await composer(a1.page).fill('ac :blo');
	await expect(a1.page.getByRole('listbox', { name: 'Mention suggestions' }).getByRole('option').first()).toContainText(':blob:');
	await composer(a1.page).press('Enter');
	await expect(composer(a1.page)).toHaveValue(/^ac <:blob:[^>]+>$/);
	await composer(a1.page).press('Enter');
	await expect(msg(b.page, 'ac').locator('img[alt=":blob:"]')).toBeVisible();
	await composer(a1.page).fill('ok :tad');
	await a1.page.getByRole('listbox', { name: 'Mention suggestions' }).getByRole('option').filter({ hasText: '🎉' }).click();
	await expect(composer(a1.page)).toHaveValue('ok 🎉');
	await composer(a1.page).press('Enter');
	await expect(msg(b.page, 'ok 🎉')).toBeVisible();
});

test('bio, avatar and status are seen by another user', async ({ browser }) => {
	const [{ id: ALICE, name: ALICE_NAME }, { id: BOB, name: BOB_NAME }] = [person('gina'), person('hugo')];
	const { a1, b, channelUrl } = await community(browser, ALICE, BOB);

	await a1.page.goto('/settings');
	// A bio and an avatar, seen by Bob on Alice's profile; and a status.
	await a1.page.getByRole('button', { name: 'Account', exact: true }).click();
	await a1.page.getByRole('button', { name: 'Edit bio' }).click();
	await a1.page.getByLabel('Your bio').fill('Hello from the e2e test');
	await a1.page.locator('.card', { has: a1.page.getByLabel('Your bio') }).getByRole('button', { name: 'Save', exact: true }).click();
	await expect(a1.page.getByText('Bio saved.')).toBeVisible();
	await a1.page.locator('input[type=file]').first().setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
	// The picture is shown as the server serves it before it is used.
	await a1.page.getByRole('dialog', { name: 'New avatar' }).getByRole('button', { name: 'Use it' }).click();
	await expect(a1.page.getByText('Avatar changed.')).toBeVisible();
	const statusButton = a1.page.getByRole('button', { name: 'Set status' }).first();
	await statusButton.click();
	const statusDialog = a1.page.getByRole('dialog', { name: 'Set status' });
	// It opens beside its button, and a press outside closes it while nothing was typed.
	const from = (await statusButton.boundingBox())!;
	const small = (await statusDialog.boundingBox())!;
	expect(Math.abs(small.x - (from.x + from.width + 8))).toBeLessThan(3);
	expect(small.y + small.height).toBeLessThanOrEqual(a1.page.viewportSize()!.height);
	await a1.page.mouse.click(small.x + small.width + 60, 200);
	await expect(statusDialog).toBeHidden();
	await statusButton.click();
	await statusDialog.getByLabel('Status text').fill('Writing e2e');
	await statusDialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(statusDialog).toHaveCount(0);
	await expect(a1.page.getByText('Writing e2e').first()).toBeVisible();

	await b.page.goto(channelUrl);
	await expect(composer(b.page)).toBeVisible();
	const bobMembers = b.page.getByRole('complementary', { name: 'Members' });
	if (!(await bobMembers.isVisible())) await b.page.getByRole('button', { name: 'Toggle member list' }).click();
	await expect(bobMembers.getByText('Writing e2e')).toBeVisible();
	await bobMembers.getByRole('button', { name: new RegExp(`^${ALICE_NAME}, .*open profile`) }).click();
	const aliceCard = b.page.getByTestId('profile-card');
	await expect(aliceCard.getByText('Hello from the e2e test')).toBeVisible();
	await expect(aliceCard.getByText('Writing e2e')).toBeVisible();
	await expect(aliceCard.locator('img')).toBeVisible();
	// The card stands beside the row that was pressed, whole on the screen, and a press outside closes it.
	const row = (await bobMembers.getByRole('button', { name: new RegExp(`^${ALICE_NAME}, `) }).boundingBox())!;
	const card = (await aliceCard.boundingBox())!;
	expect(Math.abs(card.x + card.width + 8 - row.x)).toBeLessThan(3);
	expect(card.y).toBeGreaterThanOrEqual(0);
	expect(card.y).toBeLessThanOrEqual(row.y + 1);
	expect(card.y + card.height).toBeLessThanOrEqual(b.page.viewportSize()!.height);
	await b.page.mouse.click(card.x - 40, card.y + 40);
	await expect(aliceCard).toBeHidden();
});

test('community management: categories, channels, roles, permissions and settings', async ({ browser }) => {
	const [{ id: ALICE, name: ALICE_NAME }, { id: BOB, name: BOB_NAME }] = [person('iris'), person('jack')];
	const { a1, b, channelUrl } = await community(browser, ALICE, BOB);

	// Community management (F2e). Alice owns the community; Bob is a plain member.
	await a1.page.goto(channelUrl);
	await b.page.goto(channelUrl);
	await expect(composer(a1.page)).toBeVisible();
	await expect(composer(b.page)).toBeVisible();
	const list = (page: Page) => page.getByRole('group', { name: 'Channels' });
	// A plain member sees none of the management buttons.
	await openCommunityMenu(b.page);
	await expect(b.page.getByRole('menuitem', { name: 'Community settings' })).toBeVisible();
	await expect(b.page.getByRole('menuitem', { name: 'Create a channel' })).toHaveCount(0);
	await expect(b.page.getByRole('menuitem', { name: 'Moderation' })).toHaveCount(0);
	await b.page.keyboard.press('Escape');

	// A category and channels in it.
	await list(a1.page).getByRole('button', { name: '+ New category' }).click();
	await a1.page.getByLabel('Category name').fill('Projects');
	await a1.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(list(a1.page).getByRole('button', { name: 'Projects', exact: true })).toBeVisible();
	await expect(list(b.page).getByRole('button', { name: 'Projects', exact: true })).toBeVisible();
	for (const name of ['alpha', 'beta']) {
		await a1.page.getByRole('button', { name: 'Create a channel in Projects' }).click();
		await a1.page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
		await a1.page.getByRole('dialog', { name: 'New channel' }).getByRole('button', { name: 'Create', exact: true }).click();
		await expect(list(a1.page).getByRole('link', { name })).toBeVisible();
		await expect(list(b.page).getByRole('link', { name })).toBeVisible();
	}
	const names = (page: Page) => list(page).getByRole('link').evaluateAll((els) => els.map((e) => e.textContent?.trim() ?? ''));
	const under = async (page: Page) => (await names(page)).filter((n) => n === 'alpha' || n === 'beta');
	expect(await under(a1.page)).toEqual(['alpha', 'beta']);

	// A link to a channel: `#` suggests, the pick is sent as a link, and a press opens the channel.
	await a1.page.goto(channelUrl);
	await composer(b.page).fill('see #bet');
	await expect(b.page.getByRole('listbox', { name: 'Mention suggestions' }).getByRole('option', { name: '#beta' })).toBeVisible();
	await composer(b.page).press('Enter');
	await expect(composer(b.page)).toHaveValue('see #beta ');
	await composer(b.page).press('Enter');
	await timeline(a1.page).getByRole('button', { name: '#beta', exact: true }).click();
	await expect(a1.page.getByRole('textbox', { name: 'Message #beta' })).toBeVisible();

	// Reordering: Move up from the channel's menu, then drag it back below with the mouse.
	// The menu lies over the list, at the pointer, and moves nothing.
	const betaLink = list(a1.page).getByRole('link', { name: 'beta' });
	const before = (await betaLink.boundingBox())!;
	const alphaBox = (await list(a1.page).getByRole('link', { name: 'alpha' }).boundingBox())!;
	await a1.page.mouse.click(alphaBox.x + 30, alphaBox.y + 10, { button: 'right' });
	const menu = a1.page.getByRole('menu', { name: 'Channel alpha' });
	await expect(menu).toBeVisible();
	expect(await betaLink.boundingBox()).toEqual(before);
	const menuBox = (await menu.boundingBox())!;
	expect(Math.abs(menuBox.x - (alphaBox.x + 30))).toBeLessThan(2);
	await a1.page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);
	await a1.page.getByRole('button', { name: 'Menu of beta' }).click();
	await a1.page.getByRole('menuitem', { name: 'Move up' }).click();
	await expect.poll(() => under(a1.page)).toEqual(['beta', 'alpha']);
	await expect.poll(() => under(b.page)).toEqual(['beta', 'alpha']);
	const alpha = list(a1.page).getByRole('link', { name: 'alpha' });
	const box = (await alpha.boundingBox())!;
	await list(a1.page).getByRole('link', { name: 'beta' }).dragTo(alpha, { targetPosition: { x: 40, y: box.height - 3 } });
	await expect.poll(() => under(a1.page)).toEqual(['alpha', 'beta']);
	await expect.poll(() => under(b.page)).toEqual(['alpha', 'beta']);

	// Rename a channel; delete one with the confirmation.
	await a1.page.getByRole('button', { name: 'Menu of beta' }).click();
	await a1.page.getByRole('menuitem', { name: 'Rename...' }).click();
	await a1.page.getByRole('textbox', { name: 'Name', exact: true }).fill('gamma');
	await a1.page.getByRole('dialog', { name: 'Rename' }).getByRole('button', { name: 'Save' }).click();
	await expect(list(b.page).getByRole('link', { name: 'gamma' })).toBeVisible();
	await a1.page.getByRole('button', { name: 'Menu of gamma' }).click();
	await a1.page.getByRole('menuitem', { name: 'Delete channel...' }).click();
	await expect(a1.page.getByText('The channel and all its messages are deleted for everyone.')).toBeVisible();
	await a1.page.getByRole('dialog', { name: 'Delete #gamma?' }).getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(list(b.page).getByRole('link', { name: 'gamma' })).toHaveCount(0);
	await helpersRole(a1.page, b.page, BOB_NAME);

	// A channel permission override: a private channel nobody sees until a role is let in.
	await fromCommunityMenu(a1.page, 'Create a channel');
	await a1.page.getByRole('textbox', { name: 'Name', exact: true }).fill('secret');
	await a1.page.getByRole('dialog', { name: 'New channel' }).getByRole('button', { name: 'Create', exact: true }).click();
	await expect(list(b.page).getByRole('link', { name: 'secret' })).toBeVisible();
	await a1.page.getByRole('button', { name: 'Menu of secret' }).click();
	await a1.page.getByRole('menuitem', { name: 'Permissions...' }).click();
	const perms = a1.page.getByRole('dialog', { name: 'Permissions of #secret' });
	await perms.getByRole('checkbox', { name: 'Private channel' }).check();
	await expect(perms.getByText('Who can see it')).toBeVisible();
	await perms.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(perms).toBeHidden();
	await expect(list(b.page).getByRole('link', { name: 'secret' })).toHaveCount(0);
	await a1.page.getByRole('button', { name: 'Menu of secret' }).click();
	await a1.page.getByRole('menuitem', { name: 'Permissions...' }).click();
	await perms.getByRole('checkbox', { name: 'Helpers' }).check();
	await perms.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(perms).toBeHidden();
	await expect(list(b.page).getByRole('link', { name: 'secret' })).toBeVisible();
	// It looks private, in the list and in its heading; the others do not.
	await expect(list(b.page).getByRole('link', { name: 'secret, private channel' })).toBeVisible();
	await expect(list(b.page).getByTitle('Private channel')).toHaveCount(1);
	await list(b.page).getByRole('link', { name: 'secret, private channel' }).click();
	await expect(b.page.getByRole('button', { name: 'Private channel', exact: true })).toHaveAttribute('title', 'Private channel');

	// Community settings: name, description, icon and banner.
	await fromCommunityMenu(a1.page, 'Community settings');
	const settings = a1.page.getByRole('dialog', { name: 'Community settings' });
	// The window has the same size on every tab.
	const sizes = new Set<string>();
	for (const tab of await settings.getByRole('navigation').getByRole('button').all()) {
		await tab.click();
		await expect(tab).toHaveAttribute('aria-current', 'page');
		const box = (await settings.boundingBox())!;
		sizes.add(`${Math.round(box.width)}x${Math.round(box.height)}`);
	}
	expect([...sizes]).toHaveLength(1);
	await settings.getByRole('navigation').getByRole('button').first().click();
	await settings.getByLabel('Description').fill('Where the tests live');
	await settings.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(settings.getByText('Saved.')).toBeVisible();
	await settings.getByLabel('Icon').setInputFiles({ name: 'icon.png', mimeType: 'image/png', buffer: PNG });
	await expect(settings.getByText('Icon set.')).toBeVisible();
	await settings.getByRole('button', { name: 'Change the banner...' }).click();
	const bannerDialog = a1.page.getByRole('dialog', { name: 'Community banner' });
	await bannerDialog.getByLabel('Banner picture').setInputFiles({ name: 'banner.png', mimeType: 'image/png', buffer: PNG });
	await expect(bannerDialog.getByText('Banner set.')).toBeVisible();
	await a1.page.keyboard.press('Escape');
	await a1.page.keyboard.press('Escape');
	await expect(a1.page.locator('img.banner')).toBeVisible();
	// Bob only reads the settings; deleting is the owner's alone.
	await fromCommunityMenu(b.page, 'Community settings');
	await expect(b.page.getByText('Only people who manage the community can change its icon and banner.')).toBeVisible();
	await expect(b.page.getByRole('button', { name: 'Delete community...' })).toHaveCount(0);
	await b.page.keyboard.press('Escape');

	// Create another community and delete it, typing its name; the "Another server" check.
	await a1.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a1.page.getByRole('button', { name: 'Another server' }).click();
	await expect(a1.page.getByText('Only create communities on a server you trust.')).toBeVisible();
	await a1.page.getByRole('button', { name: 'On my server' }).click();
	await expect(a1.page.getByText(/^Your server, .*, will host this community\./)).toBeVisible();
	await a1.page.getByLabel('Community name').fill('Scratch');
	await a1.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a1.page.getByRole('heading', { name: 'Scratch' })).toBeVisible();
	await fromCommunityMenu(a1.page, 'Community settings');
	await a1.page.getByRole('button', { name: 'Delete community...' }).click();
	const del = a1.page.getByRole('dialog', { name: 'Delete Scratch?' });
	await expect(del.getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();
	await del.getByLabel('Community name').fill('Scratch');
	await del.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(a1.page).toHaveURL(/\/channels\/@me$/);
	await expect(a1.page.getByTitle('Scratch')).toHaveCount(0);
});

test('moderation: auto-moderation, slow mode, a webhook, a report and a timeout', async ({ browser }) => {
	const [{ id: ALICE, name: ALICE_NAME }, { id: BOB, name: BOB_NAME }] = [person('kira'), person('lars')];
	const { a1, b, channelUrl } = await community(browser, ALICE, BOB);
	// Bob has a role that manages channels; the slow mode part takes it away again.
	await helpersRole(a1.page, b.page, BOB_NAME);

	// Moderation (F2e): auto-moderation, slow mode, a webhook, a report acted on, a timeout from the user menu.
	await a1.page.goto(channelUrl);
	await b.page.goto(channelUrl);
	await expect(composer(b.page)).toBeVisible();
	const list = (page: Page) => page.getByRole('group', { name: 'Channels' });
	const here = (await list(a1.page).locator('a[aria-current=page]').first().innerText()).trim();
	await fromCommunityMenu(a1.page, 'Moderation');
	const modal = a1.page.getByRole('dialog', { name: 'Moderation' });
	// A blocking rule: Bob's app refuses the message and says which rule.
	await modal.getByRole('button', { name: 'Auto-moderation' }).click();
	await modal.getByLabel('Rule name').fill('No ads');
	await modal.getByLabel('Patterns').fill('buy cheap');
	await modal.getByRole('button', { name: 'Add rule' }).click();
	await modal.getByRole('button', { name: 'Save rules' }).click();
	await expect(modal.getByText("Rules saved. Members' apps pick them up now.")).toBeVisible();
	await slow(b.page, 'please buy cheap things');
	await expect(b.page.getByRole('alert').filter({ hasText: 'Blocked by the community rule "No ads"' })).toBeVisible();
	await expect(msg(b.page, 'buy cheap').getByText('Message not sent.')).toBeVisible();
	await msg(b.page, 'buy cheap').getByRole('button', { name: 'Discard' }).click();
	// Slow mode of the channel, enforced on Bob (moderators are not held back, so Alice takes his role away first).
	await a1.page.keyboard.press('Escape');
	await a1.page.getByRole('complementary', { name: 'Members' }).getByRole('button', { name: new RegExp(`^${BOB_NAME}, .*open profile`) }).click();
	await a1.page.getByRole('button', { name: 'Remove Helpers' }).click();
	await expect(a1.page.getByRole('button', { name: 'Remove Helpers' })).toBeHidden();
	await a1.page.keyboard.press('Escape');
	await openCommunityMenu(b.page);
	await expect(b.page.getByRole('menuitem', { name: 'Create a channel' })).toHaveCount(0);
	await b.page.keyboard.press('Escape');
	await fromCommunityMenu(a1.page, 'Moderation');
	await modal.getByRole('button', { name: 'Slow mode' }).click();
	await modal.getByLabel(`Slow mode seconds for ${here}`).fill('300');
	await modal.getByRole('button', { name: `Set slow mode of ${here}` }).click();
	await expect(modal.getByText('Slow mode is 300 seconds.')).toBeVisible();
	await slow(b.page, 'first after slow mode');
	await expect(msg(b.page, 'first after slow mode')).toBeVisible();
	await slow(b.page, 'second too soon');
	await expect(msg(b.page, 'second too soon').getByText('Message not sent.')).toBeVisible();
	await msg(b.page, 'second too soon').getByRole('button', { name: 'Discard' }).click();
	await modal.getByLabel(`Slow mode seconds for ${here}`).fill('0');
	await modal.getByRole('button', { name: `Set slow mode of ${here}` }).click();
	await expect(modal.getByText('Slow mode is off.')).toBeVisible();
	// A webhook: created, its link shown once, and a program posts through it.
	await a1.page.keyboard.press('Escape');
	await fromCommunityMenu(a1.page, 'Community settings');
	const hooks = a1.page.getByRole('dialog', { name: 'Community settings' });
	await hooks.getByRole('button', { name: 'Webhooks' }).click();
	await hooks.getByLabel('Webhook name').fill('Deploys');
	await hooks.getByRole('button', { name: 'Create webhook' }).click();
	await expect(hooks.getByText('Webhook "Deploys" is ready')).toBeVisible();
	const hookUrl = await hooks.getByLabel('Webhook link').inputValue();
	expect(hookUrl).toMatch(/^https?:\/\//);
	const posted = await a1.page.request.post(hookUrl, { data: { content: 'build passed' } });
	expect(posted.ok()).toBe(true);
	await expect(msg(a1.page, 'build passed')).toBeVisible();
	await expect(msg(b.page, 'build passed')).toBeVisible();
	await hooks.getByRole('button', { name: 'Done' }).click();
	await expect(hooks.getByRole('list', { name: 'Webhooks' }).getByText('Deploys')).toBeVisible();
	await hooks.getByRole('button', { name: 'Rename Deploys' }).click();
	await hooks.getByLabel('New name').fill('Builds');
	await hooks.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(hooks.getByRole('list', { name: 'Webhooks' }).getByText('Builds')).toBeVisible();
	await hooks.getByRole('button', { name: 'Delete Builds' }).click();
	await hooks.getByRole('button', { name: 'Confirm delete Builds' }).click();
	await expect(hooks.getByText('No webhooks yet.')).toBeVisible();
	await a1.page.keyboard.press('Escape');
	// Bob reports a message of Alice; Alice acts on the report and the message goes.
	await slow(a1.page, 'rude words from Alice');
	await expect(msg(b.page, 'rude words')).toBeVisible();
	await tool(b.page, 'rude words', 'Report message');
	const report = b.page.getByRole('dialog', { name: 'Report this message' });
	await report.getByLabel('Harassment').check();
	await report.getByLabel('Comment').fill('please look');
	await report.getByRole('button', { name: 'Report', exact: true }).click();
	await expect(b.page.getByText('Reported. The moderators will look at it.')).toBeVisible();
	await fromCommunityMenu(a1.page, 'Moderation');
	await modal.getByRole('button', { name: 'Reports' }).click();
	await expect(modal.getByText('Comment: please look')).toBeVisible();
	await modal.getByRole('button', { name: 'Delete message' }).click();
	await expect(modal.getByText('Done. The audit log has it.')).toBeVisible();
	await expect(msg(a1.page, 'rude words')).toHaveCount(0);
	await expect(msg(b.page, 'rude words')).toHaveCount(0);
	await modal.getByRole('button', { name: 'Audit log' }).click();
	await expect(modal.getByRole('list', { name: 'Audit log' }).getByText(/message/i).first()).toBeVisible();
	await a1.page.keyboard.press('Escape');
	// Alice times Bob out from the user menu (confirmed first); Bob cannot write after.
	await a1.page.getByRole('complementary', { name: 'Members' }).getByRole('button', { name: new RegExp(`^${BOB_NAME}, `) }).click({ button: 'right' });
	const menu = a1.page.getByRole('menu');
	await expect(menu.getByRole('menuitem', { name: 'Kick' })).toBeVisible();
	await menu.getByRole('menuitem', { name: 'Time out 10 min' }).click();
	const confirm = a1.page.getByRole('dialog', { name: /^Time .* out for 10 min\?$/ });
	await confirm.getByLabel('Reason').fill('cool off');
	await confirm.getByRole('button', { name: 'Time out' }).click();
	await expect(a1.page.getByText(/is timed out for 10 min\./)).toBeVisible();
	await slow(b.page, 'can I talk');
	await expect(msg(b.page, 'can I talk').getByText('Message not sent.')).toBeVisible();
	await msg(b.page, 'can I talk').getByRole('button', { name: 'Discard' }).click();
	// Bob (not a moderator of Alice) gets no mod lines on Alice.
	await b.page.getByRole('complementary', { name: 'Members' }).getByRole('button', { name: new RegExp(`^${ALICE_NAME}, `) }).click({ button: 'right' });
	await expect(b.page.getByRole('menuitem', { name: 'Profile' })).toBeVisible();
	await expect(b.page.getByRole('menuitem', { name: 'Kick' })).toHaveCount(0);
	await b.page.keyboard.press('Escape');
});

test('read receipts, a muted channel, a pinned channel and a rail folder', async ({ browser }) => {
	const [{ id: ALICE, name: ALICE_NAME }, { id: BOB, name: BOB_NAME }] = [person('maya'), person('nils')];
	const { a1, b, channelUrl } = await community(browser, ALICE, BOB);
	const { dmUrl, bDm } = await startDm(a1.page, b.page, BOB_NAME);

	// --- DMs, privacy, notifications, read receipts, pinned channels and the rail (F2f)
	const bobMutedLine = () => b.page.getByTitle('E2E');
	// A read receipt: Bob has the DM open; Alice's message shows as read by him, and turning sharing off
	// for this chat takes it away again.
	await a1.page.goto(dmUrl);
	await b.page.goto(bDm);
	await expect(composer(b.page)).toBeVisible();
	await slow(a1.page, 'receipt probe');
	await expect(timeline(b.page).getByText('receipt probe')).toBeVisible();
	await expect(timeline(a1.page).getByRole('button', { name: new RegExp(`^Read by ${BOB_NAME}`) })).toBeVisible({ timeout: 30_000 });
	await b.page.getByRole('button', { name: 'Conversation menu' }).click();
	await b.page.getByRole('menuitemcheckbox', { name: /^Read receipts: on/ }).click();
	await expect(b.page.getByRole('menuitemcheckbox', { name: 'Read receipts: off (this chat)' })).toBeVisible();
	await expect(timeline(a1.page).getByRole('button', { name: /^Read by/ })).toHaveCount(0, { timeout: 30_000 });
	await b.page.getByRole('menuitemcheckbox', { name: 'Read receipts: off (this chat)' }).click();
	await expect(b.page.getByRole('menuitemcheckbox', { name: 'Read receipts: on' })).toBeVisible();
	await b.page.keyboard.press('Escape');

	// A muted channel does not badge: Bob has the channel unread, then mutes it (its menu, "Notifications...").
	await b.page.goto('/channels/@me');
	await a1.page.goto(channelUrl);
	await expect(composer(a1.page)).toBeVisible();
	await slow(a1.page, 'loud message');
	await expect(bobMutedLine()).toHaveAttribute('aria-label', /unread/, { timeout: 30_000 });
	await b.page.goto(channelUrl);
	await expect(composer(b.page)).toBeVisible();
	const hereLine = b.page.getByRole('group', { name: 'Channels' }).locator('a[aria-current=page]').first();
	const hereName = (await hereLine.innerText()).trim();
	await b.page.getByRole('button', { name: `Menu of ${hereName}` }).first().click({ force: true });
	await b.page.getByRole('menuitem', { name: 'Notifications...' }).click();
	const notifs = b.page.getByRole('dialog', { name: 'Notifications' });
	await notifs.getByRole('button', { name: 'Mute until I unmute' }).click();
	await expect(notifs.getByText('Muted until you unmute')).toBeVisible();
	await b.page.keyboard.press('Escape');
	await b.page.goto('/channels/@me');
	await slow(a1.page, 'quiet message');
	// Nothing must happen, so there is no condition to wait for: give a badge time to show.
	await a1.page.waitForTimeout(1500);
	await expect(bobMutedLine()).toHaveAttribute('aria-label', 'E2E');
	// Unmuting brings the count back.
	await b.page.goto(channelUrl);
	await b.page.getByRole('button', { name: `Menu of ${hereName}` }).first().click({ force: true });
	await b.page.getByRole('menuitem', { name: 'Notifications...' }).click();
	await b.page.getByRole('dialog', { name: 'Notifications' }).getByRole('button', { name: 'Unmute', exact: true }).click();
	await b.page.keyboard.press('Escape');

	// A pinned channel: Alice pins it; it shows under "Pinned" and stays after a reload.
	await a1.page.goto(channelUrl);
	await a1.page.getByRole('button', { name: `Menu of ${hereName}` }).first().click({ force: true });
	const pinSaved = spaceSaved(a1.page, '"pinned"');
	await a1.page.getByRole('menuitem', { name: 'Pin to top' }).click();
	const pinnedHead = a1.page.getByText('Pinned', { exact: true });
	await expect(pinnedHead).toBeVisible();
	// The save goes out in the background: let it finish before the page goes away.
	await pinSaved;
	await a1.page.reload();
	await expect(composer(a1.page)).toBeVisible();
	await expect(pinnedHead).toBeVisible();
	await a1.page.getByRole('button', { name: `Menu of ${hereName}` }).first().click({ force: true });
	await a1.page.getByRole('menuitem', { name: 'Unpin' }).click();
	await expect(pinnedHead).toHaveCount(0);

	// A rail folder survives a reload: a folder of the community, named, then dissolved.
	await a1.page.getByTitle('E2E').click({ button: 'right' });
	await a1.page.getByRole('menuitem', { name: 'New folder' }).click();
	await expect(a1.page.getByRole('button', { name: /^Folder/ })).toBeVisible();
	await a1.page.getByRole('button', { name: /^Folder/ }).click({ button: 'right' });
	await a1.page.getByRole('menuitem', { name: 'Rename...' }).click();
	await a1.page.getByLabel('Name', { exact: true }).fill('Games');
	const folderSaved = spaceSaved(a1.page, 'Games');
	await a1.page.getByRole('button', { name: 'Save', exact: true }).click();
	await folderSaved;
	await a1.page.reload();
	await expect(a1.page.getByRole('button', { name: /^Folder Games/ })).toBeVisible();
	await a1.page.getByRole('button', { name: /^Folder Games/ }).click();
	await expect(a1.page.getByTitle('E2E')).toBeVisible();
	await a1.page.getByRole('button', { name: /^Folder Games/ }).click({ button: 'right' });
	await a1.page.getByRole('menuitem', { name: 'Dissolve folder' }).click();
	await expect(a1.page.getByRole('button', { name: /^Folder/ })).toHaveCount(0);
});

test('message requests, who can message me, and personal invite links', async ({ browser }) => {
	const owner = person('olga');
	const ALICE_NAME = owner.name;
	// The owner has two devices, the second one restored from the key backup: they share the one
	// current request key, and the requests are read on the second.
	const first = await device(browser, owner.id);
	await expect(first.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await first.page.goto('/settings');
	await first.page.getByRole('button', { name: 'Security', exact: true }).click();
	await first.page.getByRole('button', { name: 'Create a recovery code' }).click();
	const recovery = (await first.page.getByTestId('recovery-code').innerText()).trim();
	await first.page.getByRole('button', { name: 'I saved it' }).click();
	const a1 = await device(browser, owner.id);
	await a1.page.getByLabel('Recovery code').fill(recovery);
	await a1.page.getByRole('button', { name: 'Use recovery code' }).click();
	await expect(a1.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await a1.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a1.page.getByLabel('Community name').fill('E2E');
	await a1.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a1.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const channelUrl = a1.page.url();
	await a1.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a1.page.getByLabel('Invite link').inputValue();
	await a1.page.keyboard.press('Escape');

	// Message requests and who can message me. Carol and Erin join the community and write to Alice
	// from the member list: Alice accepts nobody she does not know, so each is a request.
	async function joinAndMessageAlice(user: string, text: string) {
		const d = await device(browser, user);
		await expect(d.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
		await d.page.goto(invite);
		await d.page.getByRole('button', { name: 'Accept invite' }).click();
		await expect(d.page).toHaveURL(channelUrl);
		const list = d.page.getByRole('complementary', { name: 'Members' });
		if (!(await list.isVisible())) await d.page.getByRole('button', { name: 'Toggle member list' }).click();
		await list.getByRole('button', { name: new RegExp(`^${ALICE_NAME}, .*open profile`) }).click();
		await d.page.getByTestId('profile-card').getByRole('button', { name: 'Message' }).click();
		await send(extraLane(d.page), text);
		await expect(extraLane(d.page).getByText(text)).toBeVisible();
		await makeMainAndClose(d.page);
		return d;
	}
	const carol = await joinAndMessageAlice(CAROL, 'hi from carol');
	const erin = await joinAndMessageAlice(ERIN, 'hi from erin');
	await a1.page.goto('/channels/@me');
	await a1.page.getByRole('button', { name: /Message requests/ }).click();
	const aliceRequests = a1.page.getByRole('dialog', { name: 'Message requests' });
	await expect(aliceRequests.getByText('carol@localhost')).toBeVisible({ timeout: 30_000 });
	await expect(aliceRequests.getByText('erin@localhost')).toBeVisible();
	// The first messages open: Alice's devices share the one current request key (core §4.3.8).
	await expect(aliceRequests.getByText('hi from carol')).toBeVisible({ timeout: 30_000 });
	await expect(aliceRequests.getByText('hi from erin')).toBeVisible();
	const carolCard = aliceRequests.locator('.card').filter({ hasText: 'carol@localhost' });
	const erinCard = aliceRequests.locator('.card').filter({ hasText: 'erin@localhost' });
	// Ignoring marks it; stopping brings the button back.
	await carolCard.getByRole('button', { name: 'Ignore', exact: true }).click();
	await expect(carolCard.getByRole('button', { name: 'Stop ignoring' })).toBeVisible();
	// Blocking (and reporting) removes the other.
	await erinCard.getByRole('button', { name: 'Block and report' }).click();
	await expect(aliceRequests.getByText('erin@localhost')).toHaveCount(0);
	await expect(aliceRequests.getByText('carol@localhost')).toBeVisible();
	await a1.page.keyboard.press('Escape');

	// Who can message me: the setting is "only people I accepted" until Alice changes it.
	await a1.page.goto('/settings');
	await a1.page.getByRole('button', { name: 'Who can message me' }).click();
	const privacy = a1.page.getByRole('dialog', { name: 'Who can message me' });
	await expect(privacy.getByRole('radio', { name: /Only people I accepted/ })).toHaveAttribute('aria-checked', 'true');
	await privacy.getByRole('radio', { name: /People who share a community/ }).click();
	await expect(privacy.getByRole('radio', { name: /People who share a community/ })).toHaveAttribute('aria-checked', 'true');
	await a1.page.keyboard.press('Escape');
	await a1.page.getByRole('button', { name: 'Who can message me' }).click();
	await expect(a1.page.getByRole('dialog', { name: 'Who can message me' }).getByRole('radio', { name: /People who share a community/ })).toHaveAttribute('aria-checked', 'true');
	await a1.page.keyboard.press('Escape');
	// Strictest setting: a stranger gets one message into a request and no more until it is accepted.
	await send(carol.page, 'second try from carol');
	await expect(carol.page.getByText('Message not sent.')).toBeVisible({ timeout: 30_000 });
	await expect(a1.page.getByText('second try from carol')).toHaveCount(0);

	// A personal invite link: Dave uses it and has a chat with Alice at once (no request); Alice revokes it,
	// and Carol, opening it afterwards, finds nothing.
	await a1.page.getByRole('button', { name: 'Invite to DM' }).click();
	const links = a1.page.getByRole('dialog', { name: 'Invite to DM' });
	await links.getByRole('button', { name: 'New link' }).click();
	const personal = (await links.locator('code.link').first().innerText()).trim();
	expect(personal).toMatch(/\/invite\/.+/);
	const dave = await device(browser, DAVE);
	await expect(dave.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	await dave.page.goto(personal);
	await expect(dave.page.getByText('invites you to chat')).toBeVisible();
	await dave.page.getByRole('button', { name: 'Start the chat' }).click();
	await expect(dave.page).toHaveURL(/\/channels\/@me\/.+/);
	await send(dave.page, 'hello via your link');
	await a1.page.keyboard.press('Escape');
	await a1.page.goto('/channels/@me');
	await expect(a1.page.getByRole('link', { name: new RegExp('^dave') })).toBeVisible({ timeout: 30_000 });
	await a1.page.goto('/settings');
	await a1.page.getByRole('button', { name: 'Invite to DM' }).click();
	await expect(a1.page.getByRole('dialog', { name: 'Invite to DM' }).getByText('1 used')).toBeVisible();
	await a1.page.getByRole('dialog', { name: 'Invite to DM' }).getByRole('button', { name: 'Revoke' }).click();
	await expect(a1.page.getByRole('dialog', { name: 'Invite to DM' }).getByText('You have no links yet.')).toBeVisible();
	await a1.page.keyboard.press('Escape');
	await carol.page.goto(personal);
	await expect(carol.page.getByRole('heading', { name: 'This invite does not work' })).toBeVisible();
});

/** The devices of a test are closed after it: they would go on working beside the next ones. */
test('an invite link in a message shows the community, with Join and then Open', async ({ browser }) => {
	const [alice, bob] = [person('ylva'), person('yngve')];
	const { a1, b, channelUrl } = await community(browser, alice.id, bob.id);
	await a1.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a1.page.getByLabel('Community name').fill('Garden');
	await a1.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a1.page.getByRole('button', { name: 'Invite people' })).toBeVisible();
	await expect(a1.page).not.toHaveURL(channelUrl);
	await a1.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a1.page.getByLabel('Invite link').inputValue();
	await a1.page.keyboard.press('Escape');
	await a1.page.goto(channelUrl);
	await send(a1.page, `come along ${invite}`);

	const card = timeline(b.page).getByRole('group', { name: 'Invite to Garden' });
	await expect(card.getByText('1 member')).toBeVisible();
	// No empty space where a description would stand.
	expect((await card.boundingBox())!.height).toBeLessThan(130);
	await card.getByRole('button', { name: 'Join Garden' }).click();
	// The way of the invite page, not past it.
	await b.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(b.page.getByRole('button', { name: 'Join Garden' })).toBeHidden();
	await expect(b.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await expect(b.page).not.toHaveURL(channelUrl);
	await b.page.goto(channelUrl);
	await expect(card.getByRole('button', { name: 'Open Garden' })).toBeVisible();
	await close(browser);
});

async function close(browser: Browser) {
	for (const context of browser.contexts()) await context.close();
}

// On a failure, what every device showed.
test.afterEach(async ({ browser }, info) => {
	if (info.status === info.expectedStatus) return close(browser);
	let i = 0;
	for (const context of browser.contexts()) {
		for (const page of context.pages()) {
			const name = `page-${++i}.png`;
			await page.screenshot({ path: info.outputPath(name) }).catch(() => {});
			console.log(`[${name}] ${page.url()}`);
		}
	}
	await close(browser);
});

test('an emoji of a community the reader is not in, in a channel, a reaction and a DM', async ({ browser }) => {
	const [{ id: ALICE }, { id: BOB, name: BOB_NAME }] = [person('tuva'), person('truls')];
	const { a1, b, channelUrl } = await community(browser, ALICE, BOB);

	// A community of Alice's own, with an emoji; Bob never joins it.
	await a1.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a1.page.getByLabel('Community name').fill('Club');
	await a1.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a1.page).not.toHaveURL(channelUrl);
	await expect(composer(a1.page)).toBeVisible();
	await fromCommunityMenu(a1.page, 'Community settings');
	const expr = a1.page.getByRole('dialog', { name: 'Community settings' });
	await expr.getByRole('button', { name: 'Emoji & stickers', exact: true }).click();
	await expr.locator('input[type=file]').setInputFiles({ name: 'far.png', mimeType: 'image/png', buffer: PNG });
	await expr.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(expr.getByText('Added :far:')).toBeVisible();
	await expr.getByRole('button', { name: 'Close' }).click();

	await a1.page.goto(channelUrl);
	await b.page.goto(channelUrl);
	await expect(composer(a1.page)).toBeVisible();
	await slow(a1.page, 'from afar :far:');
	await expect(msg(b.page, 'from afar').locator('.md img[alt=":far:"]')).toBeVisible();

	// A reaction with it, which Bob joins without having the emoji.
	await tool(a1.page, 'thanks', 'Add reaction');
	await a1.page.getByRole('dialog', { name: 'Reaction picker' }).getByRole('button', { name: ':far:', exact: true }).click();
	const theirs = msg(b.page, 'thanks').getByRole('button', { name: /^:far: 1/ });
	await expect(theirs.locator('img')).toBeVisible();
	await theirs.click();
	await expect(msg(a1.page, 'thanks').getByRole('button', { name: /^:far: 2/ })).toBeVisible();

	await startDm(a1.page, b.page, BOB_NAME);
	await slow(a1.page, 'and here :far:');
	await expect(msg(b.page, 'and here').locator('.md img[alt=":far:"]')).toBeVisible();
});
