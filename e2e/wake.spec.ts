// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// A phone stops the page while it is not shown, for longer than the server keeps its session.
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { test } from './csp';
import { composer, device, person, slow, timeline } from './helpers';

/** Lets the clock of the page jump, and refuses to resume the gateway session after that. */
async function phone(context: BrowserContext) {
	let refuse = 0;
	let away = false;
	await context.addInitScript(() => {
		const now = Date.now.bind(Date);
		const w = window as unknown as { jump: number };
		w.jump = 0;
		const long: number[] = ((window as unknown as { long: number[] }).long = []);
		new PerformanceObserver((l) => long.push(...l.getEntries().map((e) => e.duration))).observe({ type: 'longtask' });
		Date.now = () => now() + w.jump;
	});
	await context.routeWebSocket(/\/\.p2\/core\/v1\/gateway/, (app) => {
		const server = app.connectToServer();
		sockets.add(app);
		app.onMessage((m) => {
			if (refuse > 0 && JSON.parse(String(m)).op === 5) {
				refuse--;
				void app.close({ code: 4010, reason: 'session cannot be resumed' });
				void server.close();
				return;
			}
			server.send(m);
		});
		server.onMessage((m) => {
			if (!away) app.send(m);
		});
	});
	return {
		/** Stops the page like the system does: nothing in it runs, and the server gives it up. */
		async stop(page: Page): Promise<(jump: number) => Promise<void>> {
			let go = () => {};
			const held = new Promise<void>((ok) => (go = ok));
			await page.route('**/api/hold', async (r) => {
				await held;
				await r.fulfill({ body: '' });
			});
			// A synchronous request holds the main thread until it is answered.
			const stopped = page.evaluate(() => {
				const r = new XMLHttpRequest();
				r.open('GET', '/api/hold', false);
				r.send();
				return new Promise<void>((ok) => {
					const w = window as unknown as { jump: number; wake: (ms: number) => void };
					w.wake = (ms) => (w.jump += ms);
					ok();
				});
			});
			await page.waitForTimeout(100);
			away = true;
			return async (jump) => {
				refuse = 1;
				for (const s of sockets) void s.close({ code: 4000, reason: 'gone' }).catch(() => {});
				sockets.clear();
				away = false;
				go();
				await stopped;
				await page.evaluate((ms) => (window as unknown as { wake: (ms: number) => void }).wake(ms), jump);
				await page.unroute('**/api/hold');
			};
		}
	};
}
test.use({ actionTimeout: 15_000 });
const sockets = new Set<{ close(o: { code: number; reason: string }): Promise<void> }>();

/** What the page did for longer than 50 ms since the last call, longest first. */
const longTasks = (page: Page) =>
	page.evaluate(() => (window as unknown as { long: number[] }).long.splice(0).map(Math.round).sort((a, b) => b - a));

// `WAKE_MESSAGES` (50) and `WAKE_GROUPS` (25) make it the size at which reading a page once held a
// slow phone for seconds; it then takes minutes.
const MESSAGES = Number(process.env.WAKE_MESSAGES ?? 4);
const GROUPS = Number(process.env.WAKE_GROUPS ?? 1);

test('what was written while the phone had stopped the app is there when it comes back', async ({ browser }) => {
	test.setTimeout(120_000 + MESSAGES * 5_000 + GROUPS * 10_000);
	const a = await device(browser, person('rita').id);
	await a.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await a.page.getByLabel('Community name').fill('Pause');
	await a.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(a.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	await a.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await a.page.getByLabel('Invite link').inputValue();
	await a.page.keyboard.press('Escape');

	const b = await device(browser, person('otto').id);
	await expect(b.page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	const phoneB = await phone(b.context);
	await b.page.goto(`/invite/${invite.split('/invite/')[1]}`);
	await b.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(composer(b.page)).toBeVisible();
	await slow(a.page, 'before');
	await expect(timeline(b.page).getByText('before')).toBeVisible();
	await slow(b.page, 'from the phone');
	await expect(timeline(a.page).getByText('from the phone')).toBeVisible();
	const home = b.page.url();
	for (let g = 0; g < GROUPS; g++) {
		await b.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
		await b.page.getByLabel('Community name').fill(`More ${g}`);
		await b.page.getByRole('button', { name: 'Create', exact: true }).click();
		await expect(b.page.getByLabel('Community name')).toHaveCount(0);
		await slow(b.page, `in ${g}`);
	}
	await b.page.goto(home);
	await expect(timeline(b.page).getByText('before')).toBeVisible();

	// As slow as a phone.
	const cdp = await b.context.newCDPSession(b.page);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
	const wake = await phoneB.stop(b.page);
	for (let i = 0; i < MESSAGES; i++) {
		await slow(a.page, `while away ${i}`);
		const m = timeline(a.page).locator('.msg').last();
		await m.hover();
		await m.getByRole('button', { name: /^React with/ }).first().click();
	}
	await wake(540_000);
	const at = Date.now();
	await longTasks(b.page);
	await expect(timeline(b.page).getByText(`while away ${MESSAGES - 1}`, { exact: true })).toBeVisible({ timeout: 25_000 });
	const shown = Date.now() - at;
	await b.page.waitForTimeout(3000);
	const long = await longTasks(b.page);
	console.log(`shown after ${shown} ms; ${long.reduce((x, y) => x + y, 0)} ms in long tasks: ${long.slice(0, 6)}`);
	await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
	// The clock is right again: nobody takes a message from the future.
	await b.page.evaluate(() => void ((window as unknown as { jump: number }).jump = 0));
	await slow(b.page, 'back again');
	await expect(timeline(b.page).locator('.msg.failed')).toHaveCount(0);
	await expect(timeline(a.page).getByText('back again')).toBeVisible();

	// A client that crashes is loaded again, and what is being written stays.
	await composer(b.page).fill('half a sentence');
	const told = b.page.waitForEvent('console', { predicate: (m) => m.text().startsWith('Harmony had stopped') });
	const loaded = b.page.waitForEvent('load');
	await b.page.evaluate(() => void setTimeout(() => { throw new WebAssembly.RuntimeError('unreachable'); }));
	await loaded;
	expect((await told).text()).toContain('"why":"crash"');
	await expect(composer(b.page)).toHaveValue('half a sentence');
	await slow(b.page, 'and the rest');
	await expect(timeline(a.page).getByText('and the rest')).toBeVisible();

	// What is shown once is not taken from the user: they are asked.
	await composer(b.page).fill('another half');
	await b.page.evaluate(() => {
		document.body.append(Object.assign(document.createElement('dialog'), { open: true, id: 'code' }));
		setTimeout(() => { throw new WebAssembly.RuntimeError('unreachable'); });
	});
	const ask = b.page.getByRole('button', { name: 'Reload', exact: true });
	await expect(ask).toBeVisible();
	const again = b.page.waitForEvent('load');
	await ask.click();
	await again;
	await expect(composer(b.page)).toHaveValue('another half');
});
