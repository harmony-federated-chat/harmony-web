// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Somebody who chose Invisible is never seen online, also not while their reloaded app connects
// (spec §2.10): everything the server tells the other one is watched from before the reload.
import { expect, type Page } from '@playwright/test';
import { test } from './csp';
import { composer, device, person } from './helpers';

/** Every presence the gateway tells the page, and the account's own FID, from the next
 * connection on. */
function listen(page: Page) {
	const heard: { fid: string; status: string }[] = [];
	const own: { fid?: string; readies: number } = { readies: 0 };
	const walk = (value: unknown) => {
		if (!value || typeof value !== 'object') return;
		const { fid, status, session_id } = value as Record<string, unknown>;
		if (typeof fid === 'string' && typeof status === 'string') heard.push({ fid, status });
		if (typeof fid === 'string' && typeof session_id === 'string' && 'read_states' in value) {
			own.fid = fid;
			own.readies++;
		}
		Object.values(value).forEach(walk);
	};
	page.on('websocket', (ws) => ws.on('framereceived', (frame) => walk(JSON.parse(String(frame.payload)))));
	return { heard, own, of: (fid: string) => heard.filter((p) => p.fid === fid).map((p) => p.status) };
}

test('somebody invisible is not seen online while the reloaded app connects', async ({ browser }) => {
	test.setTimeout(180_000);
	const a = await device(browser, person('mona').id);
	await expect(a.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const watcher = listen(a.page);
	await a.page.reload();
	await a.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a.page.getByLabel('Community name').fill('Unseen');
	await a.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await a.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a.page.getByLabel('Invite link').inputValue();
	await a.page.keyboard.press('Escape');

	const b = await device(browser, person('nick').id);
	await expect(b.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const self = listen(b.page);
	await b.page.goto(`/invite/${invite.split('/invite/')[1]}`);
	await b.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(composer(b.page)).toBeVisible();
	await expect.poll(() => self.own.fid).toBeTruthy();
	const nick = self.own.fid!;
	await expect.poll(() => watcher.of(nick).at(-1)).toBe('online');

	const status = b.page.getByLabel('Your status');
	await status.selectOption({ label: 'Invisible' });
	await expect.poll(() => watcher.of(nick).at(-1)).toBe('offline');

	const from = watcher.of(nick).length;
	const readies = self.own.readies;
	await b.page.reload();
	await expect.poll(() => self.own.readies, { timeout: 60_000 }).toBeGreaterThan(readies);
	await expect(status).toHaveValue('offline');
	// The status follows `ready` at once; give what it causes time to arrive.
	await a.page.waitForTimeout(3000);
	expect(watcher.of(nick).slice(from).filter((s) => s !== 'offline')).toEqual([]);

	// Still watched: choosing Online is told.
	await status.selectOption({ label: 'Online' });
	await expect.poll(() => watcher.of(nick).at(-1)).toBe('online');
	await a.context.close();
	await b.context.close();
});
