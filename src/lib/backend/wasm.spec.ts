// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { Backend } from './backend';
import type { BackendEvent } from './types';
import type * as W from './wasm-api';
import { WasmBackend, type BrowserEnv } from './wasm';

const ORIGIN = 'https://chat.example';
const ME = 'alice@chat.example';
const BOB = 'bob@chat.example';

function memoryStorage() {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v),
		removeItem: (k: string) => void data.delete(k)
	};
}

const session: W.WasmSession = { fid: ME, sessionId: 'sess-1', serverUrl: ORIGIN };

function named(name: string, extra: Record<string, unknown> = {}) {
	return Object.assign(new Error(name), { name }, extra);
}

/** A fake harmony-wasm module that records what the backend asks of it. */
function fake(opts: { saved?: boolean; offline?: boolean } = {}) {
	const log: string[] = [];
	const saved = new Map<string, W.WasmSession>(opts.saved ? [['default', session]] : []);
	let onEvent: (e: W.ChatEvent) => void = () => {};
	let proofs: (string | null | undefined)[] = [];
	const chat: Partial<W.WasmChat> = {
		fid: ME,
		sessionId: 'sess-1',
		close: () => void log.push('close'),
		logout: async () => {
			if (opts.offline) throw new Error('offline');
			log.push('logout');
		},
		listCommunities: async () => [{ id: 'g1', name: 'Friends', owner: ME }],
		getCommunity: async (id) => {
			log.push(`getCommunity ${id}`);
			return {
				community: { id, name: 'Friends' },
				channels: [{ id: 'c1', type: 'text', name: 'general', position: 0 }],
				roles: [{ id: 'r1', name: 'Mods', position: 1, hoist: true }]
			};
		},
		listMembers: async (_id, after) =>
			after
				? { items: [{ community_id: 'g1', fid: BOB, roles: ['r1'] }] }
				: { items: [{ community_id: 'g1', fid: ME, roles: [] }], next: ME },
		listDms: async () => [
			{ id: 'd1', type: 'dm', recipients: [ME, BOB], created_at: 3 },
			{ id: 'd2', type: 'dm', recipients: [ME, 'eve@x'], request: true }
		],
		listMessages: async (channel, query) => {
			log.push(`listMessages ${channel} ${JSON.stringify(query)}`);
			return { items: [], has_more_before: true, has_more_after: false };
		},
		sendText: async (channel, text) => ({
			id: 'm9',
			channel_id: channel,
			author: ME,
			session_id: 'sess-1',
			created_at: 5,
			edited: false,
			thread_id: null,
			state: 'ready',
			body: { text, format: 'markdown', reply_to: null, silent: false, verification: 'currentVerified', attachments: [] }
		}),
		createInvite: async () => ({ code: 'abc' }),
		approveDevice: async (s, proof) => {
			proofs.push(proof);
			log.push(`approveDevice ${s}`);
			if (!proof) throw named('StepUpRequired', { nonce: 'n1' });
		},
		approveWithRecoveryCode: async () => {
			throw named('VaultKeyWrong');
		},
		vaultStatus: async () => ({
			exists: true,
			this_device_holds_key: true,
			has_recovery_code: false,
			has_passkey: true,
			record_count: 4
		}),
		vaultWrappers: async () => [
			{ id: 'w1', kind: 'prf', credential_id: 'cred', rp_id: 'chat.example', created_at: 7 },
			{ id: 'w2', kind: 'recovery', created_at: 8 }
		],
		addPasskey: async (provider) => {
			log.push(`addPasskey ${provider.rpId ?? 'site'}`);
			return { id: 'w3', kind: 'prf', rp_id: 'chat.example', created_at: 9 };
		},
		createRecoveryCode: async () => {
			log.push('createRecoveryCode');
			return 'ABCD-EFGH';
		},
		removeVaultWrapper: async (id) => void log.push(`removeVaultWrapper ${id}`),
		deleteVault: async (proof) => {
			proofs.push(proof);
			log.push('deleteVault');
			if (!proof) throw named('StepUpRequired', { nonce: 'n1' });
		},
		backUpKeys: async () => {
			log.push('backUpKeys');
			return 2;
		},
		restoreWithPasskey: async () => {
			log.push('restoreWithPasskey');
			return 5;
		},
		restoreWithRecoveryCode: async (code) => {
			log.push(`restoreWithRecoveryCode ${code}`);
			return 6;
		}
	};
	const mod: W.HarmonyWasm = {
		Login: {
			start: (server, redirect, hint) => {
				log.push(`Login.start ${server} ${redirect} ${hint}`);
				return { authorizeUrl: 'https://idp/authorize', save: () => 'saved-login', finish: async () => ({ enroll: async () => session }) };
			},
			restore: (s) => {
				log.push(`Login.restore ${s}`);
				return {
					authorizeUrl: '',
					save: () => s,
					finish: async (url) => {
						log.push(`finish ${url}`);
						return { enroll: async () => session };
					}
				};
			}
		},
		StepUp: {
			start: async (s, nonce, redirect) => {
				log.push(`StepUp.start ${s.sessionId} ${nonce} ${redirect}`);
				return {
					authorizeUrl: 'https://idp/step-up',
					matchesState: () => true,
					finish: (url) => `proof-of-${url}`
				};
			}
		},
		WebKeyStore: {
			open: async () => ({
				load: async (name) => saved.get(name),
				save: async (name, s) => void saved.set(name, s),
				remove: async (name) => void saved.delete(name)
			})
		},
		ChatClient: {
			start: async (_store, s, cb) => {
				log.push(`ChatClient.start ${s.sessionId}`);
				onEvent = cb;
				return chat as W.WasmChat;
			}
		},
		webAuthnPrfProvider: () => ({ register: async () => ({}), evaluate: async () => new Uint8Array(32) })
	};
	return {
		mod,
		log,
		saved,
		emit: (e: W.ChatEvent) => onEvent(e),
		get proofs() {
			return proofs;
		},
		set proofs(p) {
			proofs = p;
		}
	};
}

function env() {
	const storage = memoryStorage();
	const visited: string[] = [];
	const popups: string[] = [];
	const e: BrowserEnv = {
		origin: ORIGIN,
		storage,
		navigate: (url) => void visited.push(url),
		confirmInPopup: async (url) => {
			popups.push(url);
			return `${ORIGIN}/auth/callback?code=x&state=y`;
		},
		fetch: async () => new Response('{}', { status: 404 })
	};
	return { env: e, storage, visited, popups };
}

describe('WasmBackend: sign-in', () => {
	it('is signed out without a saved session', async () => {
		const f = fake();
		const b = new WasmBackend(f.mod, env().env);
		expect(await b.getAuthStatus()).toEqual({ authenticated: false });
	});

	it('starts the chat client of a saved session, named by its address', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		const status = await b.getAuthStatus();
		expect(status.authenticated).toBe(true);
		expect(status.user).toMatchObject({ id: ME, handle: ME, displayName: 'alice' });
		expect(f.log).toContain('ChatClient.start sess-1');
	});

	it('sends the browser to the server with a sign-in kept for the way back', async () => {
		const f = fake();
		const e = env();
		const b = new WasmBackend(f.mod, e.env);
		void b.startLogin('/channels/g1');
		await new Promise((r) => setTimeout(r));
		expect(f.log[0]).toBe(`Login.start ${ORIGIN} ${ORIGIN}/auth/callback Web browser`);
		expect(e.storage.data.get('harmony.login')).toBe('saved-login');
		expect(e.storage.data.get('harmony.returnTo')).toBe('/channels/g1');
		expect(e.visited).toEqual(['https://idp/authorize']);
	});

	it('finishes the sign-in on the way back: enrols, keeps the session and starts the client', async () => {
		const f = fake();
		const e = env();
		e.storage.setItem('harmony.login', 'saved-login');
		e.storage.setItem('harmony.returnTo', '/channels/g1');
		const b = new WasmBackend(f.mod, e.env);
		const back = await b.completeLogin(`${ORIGIN}/auth/callback?code=c&state=s`);
		expect(back).toBe('/channels/g1');
		expect(f.log).toContain(`finish ${ORIGIN}/auth/callback?code=c&state=s`);
		expect(f.saved.get('default')).toBe(session);
		expect(e.storage.data.size, 'nothing of the sign-in is left').toBe(0);
		expect((await b.getAuthStatus()).user?.id).toBe(ME);
	});

	it('refuses a way back without a started sign-in', async () => {
		const b = new WasmBackend(fake().mod, env().env);
		await expect(b.completeLogin(`${ORIGIN}/auth/callback?code=c`)).rejects.toThrow(/sign-in/);
	});

	it('signs out: ends the session on the server, closes the client and forgets the session', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		await b.logout();
		expect(f.log.filter((l) => l === 'logout' || l === 'close')).toEqual(['logout', 'close']);
		expect(f.saved.has('default')).toBe(false);
		expect(await b.getAuthStatus()).toEqual({ authenticated: false });
	});

	it('signs out on this device even when the server cannot be reached', async () => {
		const f = fake({ saved: true, offline: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		await b.logout();
		expect(f.saved.has('default')).toBe(false);
	});
});

describe('WasmBackend: chat', () => {
	async function signedIn() {
		const f = fake({ saved: true });
		const e = env();
		const b = new WasmBackend(f.mod, e.env);
		await b.getAuthStatus();
		return { f, e, b };
	}

	it('lists communities, their channels and members (every page)', async () => {
		const { b } = await signedIn();
		expect(await b.listCommunities()).toEqual([{ id: 'g1', name: 'Friends', ownerId: ME }]);
		const s = await b.listChannels('g1');
		expect(s.channels.map((c) => c.name)).toEqual(['general']);
		const m = await b.listMembers('g1');
		expect(m.members.map((x) => x.userId)).toEqual([ME, BOB]);
		expect(m.roles.map((r) => r.name)).toEqual(['Mods']);
	});

	it('lists DMs without the requests, with the people in them', async () => {
		const { b } = await signedIn();
		const r = await b.listDirectConversations();
		expect(r.conversations.map((c) => c.id)).toEqual(['d1']);
		expect(r.users.map((u) => u.id).sort()).toEqual([ME, BOB].sort());
	});

	it('pages history back and sends text', async () => {
		const { b, f } = await signedIn();
		const page = await b.getMessages('c1', { before: 'm5', limit: 40 });
		expect(page).toEqual({ messages: [], hasMore: true });
		expect(f.log).toContain('listMessages c1 {"before":"m5","limit":40}');
		const sent = await b.sendMessage('c1', { content: 'hi', nonce: 'n' });
		expect(sent).toMatchObject({ id: 'm9', content: 'hi', conversationId: 'c1', delivery: 'sent' });
	});

	it('makes invite codes and leaves out what the client cannot do yet', async () => {
		const { b } = await signedIn();
		expect(await b.createInvite('g1')).toBe('abc');
		await expect((b as Backend).editMessage('c1', 'm1', 'x')).rejects.toThrow(/not available/);
		// Background calls the UI makes on its own do not fail.
		await (b as Backend).markRead('c1', 'm1');
		await (b as Backend).sendTyping('c1');
		expect(await b.getReadStates()).toEqual([]);
	});

	it('hands mapped events to subscribers, keeping those that came before the first', async () => {
		const { b, f } = await signedIn();
		f.emit({ type: 'approvalNeeded' });
		const seen: BackendEvent[] = [];
		const stop = b.subscribe((e) => seen.push(e));
		f.emit({ type: 'messageDeleted', channel_id: 'c1', id: 'm1' });
		stop();
		f.emit({ type: 'messageDeleted', channel_id: 'c1', id: 'm2' });
		expect(seen).toEqual([
			{ type: 'approval.changed', approval: 'waiting' },
			{ type: 'message.deleted', conversationId: 'c1', messageId: 'm1' }
		]);
	});
});

describe('WasmBackend: approval', () => {
	it('confirms a sensitive action in a popup and calls again with the proof', async () => {
		const f = fake({ saved: true });
		const e = env();
		const b = new WasmBackend(f.mod, e.env);
		await b.getAuthStatus();
		await b.approveDevice('sess-2');
		expect(f.log).toContain(`StepUp.start sess-1 n1 ${ORIGIN}/auth/callback`);
		expect(e.popups).toEqual(['https://idp/step-up']);
		expect(f.proofs).toEqual([undefined, `proof-of-${ORIGIN}/auth/callback?code=x&state=y`]);
	});

	it('deletes the key backup through the same step-up popup', async () => {
		const f = fake({ saved: true });
		const e = env();
		const b = new WasmBackend(f.mod, e.env);
		await b.getAuthStatus();
		await b.deleteBackup();
		expect(e.popups).toEqual(['https://idp/step-up']);
		expect(f.proofs).toEqual([undefined, `proof-of-${ORIGIN}/auth/callback?code=x&state=y`]);
		expect(f.log.filter((l) => l === 'deleteVault')).toHaveLength(2);
	});

	it('tells the user what a wrong recovery code means', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		await expect(b.approveWithRecoveryCode('AAAAA')).rejects.toThrow('That recovery code is not right.');
	});
});

describe('WasmBackend: key backup', () => {
	async function signedIn() {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		return { f, b };
	}

	it('tells the status and lists the ways to open the backup', async () => {
		const { b } = await signedIn();
		expect(await b.backupStatus()).toEqual({
			exists: true,
			hasPasskey: true,
			hasRecoveryCode: false,
			holdsKey: true,
			records: 4
		});
		expect(await b.backupWrappers()).toEqual([
			{ id: 'w1', kind: 'passkey', rpId: 'chat.example', createdAt: 7 },
			{ id: 'w2', kind: 'recoveryCode', createdAt: 8 }
		]);
	});

	it('backs up the keys after adding a passkey or making a recovery code', async () => {
		const { f, b } = await signedIn();
		expect(await b.addBackupPasskey()).toEqual({ id: 'w3', kind: 'passkey', rpId: 'chat.example', createdAt: 9 });
		expect(await b.createRecoveryCode()).toBe('ABCD-EFGH');
		expect(f.log.filter((l) => /^(addPasskey|createRecoveryCode|backUpKeys)/.test(l))).toEqual([
			'addPasskey site',
			'backUpKeys',
			'createRecoveryCode',
			'backUpKeys'
		]);
	});

	it('removes a wrapper, backs up and restores', async () => {
		const { f, b } = await signedIn();
		await b.removeBackupWrapper('w2');
		expect(await b.backUpKeys()).toBe(2);
		expect(await b.restoreWithPasskey()).toBe(5);
		expect(await b.restoreWithRecoveryCode('CODE')).toBe(6);
		expect(f.log).toEqual(
			expect.arrayContaining(['removeVaultWrapper w2', 'restoreWithPasskey', 'restoreWithRecoveryCode CODE'])
		);
	});
});

describe('WasmBackend: messages that wait for keys', () => {
	it('lists their channels again when keys arrive and hands on those that became readable', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		const waiting: W.ChatMessage = {
			id: 'm1',
			channel_id: 'c1',
			author: BOB,
			session_id: 's',
			created_at: 1,
			edited: false,
			thread_id: null,
			state: 'pending',
			pending: 'epoch'
		};
		const seen: BackendEvent[] = [];
		b.subscribe((e) => seen.push(e));
		f.emit({ type: 'messageCreated', message: waiting });
		const ready = { ...waiting, state: 'ready' as const, pending: undefined, body: { text: 'now', format: 'markdown', reply_to: null, silent: false, verification: 'currentVerified', attachments: [] } };
		const chat = (b as unknown as { chat: W.WasmChat }).chat;
		chat.listMessages = async () => ({ items: [ready], has_more_before: false, has_more_after: false });
		f.emit({ type: 'keysUpdated' });
		await new Promise((r) => setTimeout(r));
		expect(seen.at(-1)).toMatchObject({ type: 'message.created', message: { id: 'm1', content: 'now' } });
		// Once readable, it is not asked for again.
		seen.length = 0;
		f.emit({ type: 'keysUpdated' });
		await new Promise((r) => setTimeout(r));
		expect(seen).toEqual([]);
	});
});
