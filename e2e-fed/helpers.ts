// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What the federated end-to-end tests share (scripts/e2e-fed.sh): users of two servers, a browser
// signed in at a user's own server, and the voice debug hooks.
import { expect, type Browser, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';

type Gateways = { open: WebSocketRoute[]; sockets: number; resumes: number; identifies: number };
const gateways = new WeakMap<BrowserContext, Gateways>();

/** How many gateway sockets the browser opened so far, and how many of them started with a Resume
 * (opcode 5) or a fresh Identify (opcode 2). */
export const gatewayStats = (context: BrowserContext) => {
	const { sockets, resumes, identifies } = gateways.get(context)!;
	return { sockets, resumes, identifies };
};

/** Cuts every gateway socket of the browser (the app's own, to the home server and to the hosts of
 * its communities), as a dropped connection or a server restart would. Both ends are closed with
 * 4000 (an unknown error, which the client answers with a resume; 1006 may not be sent by a
 * WebSocket, so closing with it would throw and leave the server's socket open). The app resumes
 * by itself: `gatewayStats` counts the new sockets and their Resume frames. */
export async function killGateways(context: BrowserContext) {
	for (const ws of gateways.get(context)!.open.splice(0)) await ws.close({ code: 4000, reason: 'cut by the test' });
}


const users = JSON.parse(process.env.FED_USERS!) as Record<string, { id: string; stack: 'a' | 'b' }>;
const port = process.env.FED_PORT!;
const pocket = { a: process.env.FED_POCKET_A!, b: process.env.FED_POCKET_B! };
const keys = { a: process.env.FED_KEY_A!, b: process.env.FED_KEY_B! };
export const turnPort = process.env.FED_TURN_PORT!;

/** The origin of a server (`a` or `b`): where its web app is served. */
export const origin = (stack: 'a' | 'b') => `https://${stack}.localhost:${port}`;

/** Signs the browser context in at the user's own Pocket ID with a one-time access token. */
export async function idpSignIn(context: BrowserContext, name: string) {
	const { id, stack } = users[name];
	const res = await fetch(`${pocket[stack]}/api/users/${id}/one-time-access-token`, {
		method: 'POST',
		headers: { 'X-API-KEY': keys[stack], 'content-type': 'application/json' },
		body: '{"ttl":"5m"}'
	});
	expect(res.ok, `one-time access token: ${res.status}`).toBe(true);
	const { token } = (await res.json()) as { token: string };
	const redeemed = await context.request.post(`${pocket[stack]}/api/one-time-access-token/${token}`);
	expect(redeemed.ok(), `redeem the token of ${name}: ${redeemed.status()}`).toBe(true);
}

/** Test-only hook (an init script, so no code of the app is changed): every RTCPeerConnection the
 * page makes is kept in `window.__pcs` with its configuration in `window.__ice`; `relay` forces
 * `iceTransportPolicy: "relay"` (only TURN candidates); `tcp` keeps only the TURN URLs over TCP. */
export type Hook = { relay?: boolean; tcp?: boolean };
function rtcHook(opts: { relay?: boolean; tcp?: boolean }) {
	const w = window as unknown as { RTCPeerConnection: typeof RTCPeerConnection; __pcs: RTCPeerConnection[]; __ice: RTCIceServer[][] };
	w.__pcs = [];
	w.__ice = [];
	const Orig = w.RTCPeerConnection;
	w.RTCPeerConnection = new Proxy(Orig, {
		construct(target, args: [RTCConfiguration?]) {
			const config: RTCConfiguration = { ...(args[0] ?? {}) };
			if (opts.relay) config.iceTransportPolicy = 'relay';
			if (opts.tcp) {
				config.iceServers = (config.iceServers ?? []).map((s) => ({
					...s,
					urls: ([] as string[]).concat(s.urls).filter((u) => /transport=tcp/.test(u))
				}));
			}
			w.__ice.push(config.iceServers ?? []);
			const pc = Reflect.construct(target, [config, ...args.slice(1)]) as RTCPeerConnection;
			w.__pcs.push(pc);
			return pc;
		}
	});
}

/** The ICE servers the page's peer connections were made with. */
export const iceServers = (page: Page) => page.evaluate(() => (window as unknown as { __ice: RTCIceServer[][] }).__ice.flat());

/** The local candidates the page's latest peer connection gathered: with the relay policy all of
 * them are TURN allocations (`relay`), with the protocol they were allocated over. (The selected
 * pair's own candidate may be reported as `prflx` once the SFU answers from the relayed address.) */
export async function localCandidates(page: Page) {
	return page.evaluate(async () => {
		const pcs = (window as unknown as { __pcs: RTCPeerConnection[] }).__pcs;
		const report = await pcs[pcs.length - 1].getStats();
		const out: { type: string; relayProtocol?: string }[] = [];
		report.forEach((r) => {
			if (r.type === 'local-candidate') out.push({ type: r.candidateType, relayProtocol: r.relayProtocol });
		});
		return out;
	});
}

/** A new browser (its own storage: a new device) with `name` signed in to the web app of their
 * home server. `init` scripts run in every page before the app (test-only hooks). */
export async function device(browser: Browser, name: string, init?: Hook, waits = false): Promise<{ context: BrowserContext; page: Page }> {
	const context = await browser.newContext({ ignoreHTTPSErrors: true });
	// The gateway sockets pass through the test, which can cut them (killGateways).
	const g: Gateways = { open: [], sockets: 0, resumes: 0, identifies: 0 };
	gateways.set(context, g);
	await context.routeWebSocket(/\/\.p2\/core\/v1\/gateway/, (ws) => {
		const server = ws.connectToServer();
		g.open.push(ws, server);
		g.sockets++;
		// The client's first frame after Hello is its Resume (5) or Identify (2); forward everything.
		ws.onMessage((m) => {
			if (typeof m === 'string') {
				try {
					const op = (JSON.parse(m) as { op?: number }).op;
					if (op === 5) g.resumes++;
					if (op === 2) g.identifies++;
				} catch {
					// not JSON: not ours
				}
			}
			server.send(m);
		});
		server.onMessage((m) => ws.send(m));
		ws.onClose((code, reason) => server.close({ code, reason }).catch(() => {}));
		server.onClose((code, reason) => ws.close({ code, reason }).catch(() => {}));
	});
	if (init) await context.addInitScript(rtcHook, init);
	await idpSignIn(context, name);
	const page = await context.newPage();
	page.on('pageerror', (e) => console.log(`[${name} page error] ${e.message}`));
	await page.goto(`${origin(users[name].stack)}/`);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	// A further device of the person waits to be approved instead (`waits`).
	if (!waits) await expect(page.getByRole('heading', { name: 'Direct messages', level: 2 })).toBeVisible();
	return { context, page };
}

export const call = (page: Page) => page.getByRole('region', { name: 'Voice call' });
export const room = (page: Page, channel: string) => page.getByRole('list', { name: `${channel} participants` });
export const video = (page: Page) => page.getByTestId('voice-stage').locator('video');

/** The debug hook of the engine (`window.__harmonyVoice`): frames decrypted and dropped by the
 * SFrame worker, and the inbound audio of the peer connection. */
export async function stats(page: Page) {
	return page.evaluate(() => (window as unknown as { __harmonyVoice: { stats(): Promise<Record<string, number>> } }).__harmonyVoice.stats());
}

export async function connected(page: Page, who: string) {
	const started = Date.now();
	try {
		await expect(call(page)).toContainText('Voice connected', { timeout: 60_000 });
	} catch (e) {
		const state = await page.evaluate(() => (window as unknown as { __harmonyVoice: { debug(): unknown } }).__harmonyVoice.debug()).catch(() => 'no debug');
		console.log(`[${who}] not connected after ${Date.now() - started} ms: ${JSON.stringify(state)}`);
		throw e;
	}
}

/** Both pages hear each other: decrypted frames and audio energy on each side. */
export async function bothHear(...pages: Page[]) {
	for (const p of pages) {
		await expect.poll(async () => (await stats(p)).decrypted, { timeout: 30_000 }).toBeGreaterThan(20);
		await expect.poll(async () => (await stats(p)).inboundAudioEnergy, { timeout: 30_000 }).toBeGreaterThan(0);
		expect((await stats(p)).sendEncrypted).toBeGreaterThan(20);
	}
}

/** A community "Fed voice" with a voice channel "lounge", and the people in it as two devices. With a
 * `guest` of the other server, `guest` creates the community on their own server and `host` (a
 * foreign user there) joins it by pasting the invite link into "Join with an invite" on their own
 * server's app; `k` is `host`'s device, `l` the guest's. Without a guest, `host` creates it alone. */
export async function community(browser: Browser, host: string, guest?: string, init?: Hook) {
	const foreign = !!guest && users[guest].stack !== users[host].stack;
	const maker = foreign ? guest! : host;
	const m = await device(browser, maker, init);
	await m.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Create a community' }).click();
	await m.page.getByLabel('Community name').fill('Fed voice');
	await m.page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(m.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const home = m.page.url();
	await m.page.locator('.community-name').click();
	await m.page.getByRole('menuitem', { name: 'Create a channel', exact: true }).click();
	const dialog = m.page.getByRole('dialog', { name: 'New channel' });
	await dialog.getByRole('button', { name: 'Voice', exact: true }).click();
	await dialog.getByRole('textbox', { name: 'Name', exact: true }).fill('lounge');
	await dialog.getByRole('button', { name: 'Create', exact: true }).click();
	const joinM = m.page.getByRole('button', { name: 'Join voice channel lounge' });
	await expect(joinM).toBeVisible();
	await m.page.getByRole('button', { name: 'Invite people' }).click();
	const invite = await m.page.getByLabel('Invite link').inputValue();
	// The link names the community's own server, not the page it was made on.
	expect(invite.startsWith(origin(users[maker].stack))).toBe(true);
	await m.page.keyboard.press('Escape');
	if (!guest) return { k: m, l: undefined as never, home, joinK: joinM, joinL: undefined as never, invite };
	const other = await device(browser, foreign ? host : guest, init);
	if (foreign) {
		// Signed in at b, the person pastes the link of a community of a.
		await other.page.getByRole('navigation', { name: 'Communities' }).getByRole('button', { name: 'Join with an invite' }).click();
		await other.page.getByLabel('Invite link or code').fill(invite);
		await other.page.getByRole('button', { name: 'Continue' }).click();
		await expect(other.page.getByRole('heading', { name: 'Fed voice' })).toBeVisible();
	} else {
		await other.page.goto(`${origin(users[guest].stack)}/invite/${invite.split('/invite/')[1]}`);
	}
	await other.page.getByRole('button', { name: 'Accept invite' }).click();
	await expect(other.page).toHaveURL(/\/channels\/[^@/]+\/[^/]+$/);
	const joinO = other.page.getByRole('button', { name: 'Join voice channel lounge' });
	await expect(joinO).toBeVisible();
	return foreign
		? { k: other, l: m, home, joinK: joinO, joinL: joinM, invite }
		: { k: m, l: other, home, joinK: joinM, joinL: joinO, invite };
}
