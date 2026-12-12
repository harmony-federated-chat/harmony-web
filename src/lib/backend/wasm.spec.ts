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

function textMessage(id: string, channel: string, text: string, extra: Partial<W.ChatMessage> = {}): W.ChatMessage {
	return {
		id,
		channel_id: channel,
		author: BOB,
		session_id: 's',
		created_at: 4,
		edited: false,
		thread_id: null,
		reactions: [],
		state: 'ready',
		body: { text, format: 'markdown', reply_to: null, silent: false, verification: 'currentVerified', attachments: [] },
		...extra
	};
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
		listCommunities: async () => [{ id: 'g1', name: 'Friends', owner: ME, icon: 'icon1', banner: null }],
		getCommunity: async (id) => {
			log.push(`getCommunity ${id}`);
			return {
				community: { id, name: 'Friends', icon: 'icon1', banner: null },
				channels: [{ id: 'c1', type: 'text', name: 'general', position: 0, last_message_id: '05' }],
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
			return { items: [], has_more_before: true, has_more_after: !!query.around };
		},
		focus: async (c) => void log.push(`focus ${c}`),
		listCommands: async (c) => [{ bot: BOB, commands: [{ name: 'roll', description: 'Roll', options: [] }] }],
		sendMessage: async (channel, draft) => (log.push(`sendMessage ${JSON.stringify(draft.mentions ?? null)}`), {
			id: 'm10',
			channel_id: channel,
			author: ME,
			session_id: 'sess-1',
			created_at: 6,
			edited: false,
			thread_id: null,
			reactions: [],
			state: 'ready',
			body: {
				text: draft.text ?? '',
				format: 'markdown',
				reply_to: draft.reply_to ?? null,
				silent: false,
				verification: 'currentVerified',
				attachments: draft.attachments ?? []
			}
		}),
		editMessage: async (c, m, t) => void log.push(`editMessage ${c} ${m} ${t}`),
		deleteMessage: async (c, m) => void log.push(`deleteMessage ${c} ${m}`),
		addReaction: async (c, m, e) => void log.push(`addReaction ${c} ${m} ${e}`),
		removeReaction: async (c, m, e) => void log.push(`removeReaction ${c} ${m} ${e}`),
		listReactors: async (c, m, tag) => {
			log.push(`listReactors ${c} ${m} ${tag}`);
			return [ME, BOB];
		},
		uploadAttachment: async (c, name, mime, data) => {
			log.push(`uploadAttachment ${c} ${name} ${mime} ${data.length}`);
			return { id: 'a1', name, mime, size: data.length, width: null, height: null, key: 'k' };
		},
		downloadAttachment: async (a) => {
			log.push(`downloadAttachment ${a.id}`);
			return new Uint8Array([1, 2, 3]);
		},
		listPins: async (c) => [{ pinned_by: BOB, pinned_at: 9, message: textMessage('m3', c, 'pinned') }],
		pinMessage: async (c, m) => void log.push(`pinMessage ${c} ${m}`),
		unpinMessage: async (c, m) => void log.push(`unpinMessage ${c} ${m}`),
		sendTyping: async (c) => void log.push(`sendTyping ${c}`),
		setPresence: async (s) => void log.push(`setPresence ${s}`),
		listReadStates: async () => [{ channel_id: 'c1', last_read_id: '03', mention_count: 2 }],
		markRead: async (c, m) => {
			log.push(`markRead ${c} ${m}`);
			return { channel_id: c, last_read_id: m, mention_count: 0 };
		},
		getProfile: async (fid) => ({ fid, display_name: null, avatar: fid === BOB ? 'img-bob' : null, bot: false, bio: null, banner: null, created_at: null }),
		downloadActorImage: async (fid, id) => {
			log.push(`downloadActorImage ${fid} ${id}`);
			return new Uint8Array([9]);
		},
		downloadImage: async (scope, id) => {
			log.push(`downloadImage ${scope} ${id}`);
			return new Uint8Array([8]);
		},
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
		chatRef: () => chat as W.WasmChat,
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
		expect(page).toEqual({ messages: [], hasMore: true, hasMoreAfter: false });
		expect(f.log).toContain('listMessages c1 {"before":"m5","limit":40}');
		const sent = await b.sendMessage('c1', { content: 'hi', nonce: 'n' });
		expect(sent).toMatchObject({ id: 'm10', content: 'hi', conversationId: 'c1', delivery: 'sent' });
	});

	it('sends the mentions with the message', async () => {
		const { b, f } = await signedIn();
		const mentions = { users: [BOB], roles: ['r1'], everyone: false };
		await b.sendMessage('c1', { content: 'hi <@bob>', nonce: 'n', mentions });
		expect(f.log).toContain(`sendMessage ${JSON.stringify(mentions)}`);
	});

	it('focuses a community, lists its bots commands and tells who may mention everyone', async () => {
		const { b, f } = await signedIn();
		await b.focus('g1');
		await b.focus(null);
		expect(f.log).toContain('focus g1');
		expect(f.log).toContain('focus null');
		expect(await b.listCommands('g1')).toEqual([{ bot: BOB, name: 'roll', description: 'Roll', options: [] }]);
		expect((await b.listMembers('g1')).mentionEveryone).toBe(false);
	});

	it('makes invite codes', async () => {
		const { b } = await signedIn();
		expect(await b.createInvite('g1')).toBe('abc');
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

describe('WasmBackend: messaging', () => {
	async function signedIn() {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		return { f, b };
	}

	it('edits and deletes', async () => {
		const { b, f } = await signedIn();
		await b.editMessage('c1', 'm1', 'new');
		await b.deleteMessage('c1', 'm1');
		expect(f.log).toContain('editMessage c1 m1 new');
		expect(f.log).toContain('deleteMessage c1 m1');
	});

	it('reacts and takes the reaction back', async () => {
		const { b, f } = await signedIn();
		await b.setReaction('c1', 'm1', '👍', true);
		await b.setReaction('c1', 'm1', '👍', false);
		expect(f.log).toContain('addReaction c1 m1 👍');
		expect(f.log).toContain('removeReaction c1 m1 👍');
	});

	it('sends attachments, pages around a message and tells who reacted', async () => {
		const { b, f } = await signedIn();
		const a = await b.uploadAttachment('c1', new File(['abc'], 'a.txt', { type: 'text/plain' }));
		expect(a).toMatchObject({ id: 'a1', name: 'a.txt', size: 3, mime: 'text/plain' });
		expect(f.log).toContain('uploadAttachment c1 a.txt text/plain 3');
		const sent = await b.sendMessage('c1', { content: '', attachments: [a], nonce: 'n' });
		expect(sent.attachments).toMatchObject([{ id: 'a1', name: 'a.txt' }]);
		const blob = await b.downloadAttachment(sent.attachments[0]);
		expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
		expect(f.log).toContain('downloadAttachment a1');
	});

	it('lists, sets and clears pins', async () => {
		const { b, f } = await signedIn();
		const pins = await b.listPins('c1');
		expect(pins).toMatchObject([{ pinnedBy: BOB, pinnedAt: 9, message: { id: 'm3', content: 'pinned' } }]);
		await b.setPinned('c1', 'm3', true);
		await b.setPinned('c1', 'm3', false);
		expect(f.log).toContain('pinMessage c1 m3');
		expect(f.log).toContain('unpinMessage c1 m3');
	});

	it('sends typing and presence, and marks read', async () => {
		const { b, f } = await signedIn();
		await b.sendTyping('c1');
		await b.setPresence('dnd');
		await b.setPresence('offline');
		await b.markRead('c1', '05');
		expect(f.log).toContain('sendTyping c1');
		expect(f.log).toContain('setPresence dnd');
		expect(f.log).toContain('setPresence offline');
		expect(f.log).toContain('markRead c1 05');
	});

	it('counts unread from the read states and the last message of each channel', async () => {
		const { b } = await signedIn();
		expect(await b.getReadStates()).toEqual([{ conversationId: 'c1', lastReadId: '03', unread: 1, mentions: 2 }]);
	});

	it('loads pictures of people and communities, nothing when there is none', async () => {
		const { b, f } = await signedIn();
		await b.listCommunities();
		const bob = await b.loadPicture({ user: BOB });
		expect(bob?.size).toBe(1);
		expect(await b.loadPicture({ user: ME })).toBeNull();
		expect(f.log).toContain(`downloadActorImage ${BOB} img-bob`);
		expect((await b.loadPicture({ community: 'g1', kind: 'icon' }))?.size).toBe(1);
		expect(f.log).toContain('downloadImage g1 icon1');
		expect(await b.loadPicture({ community: 'g1', kind: 'banner' })).toBeNull();
	});

	it('pages around a message', async () => {
		const { b, f } = await signedIn();
		const page = await b.getMessages('c1', { around: 'm5', limit: 40 });
		expect(f.log).toContain('listMessages c1 {"around":"m5","limit":40}');
		expect(page.hasMoreAfter).toBe(true);
	});

	it('maps reaction, typing, presence and read-state events', async () => {
		const { b, f } = await signedIn();
		const seen: BackendEvent[] = [];
		b.subscribe((e) => seen.push(e));
		f.emit({ type: 'reactionAdded', channel_id: 'c1', message_id: 'm1', tag: 't', emoji: '👍', fid: BOB, count: 2 });
		f.emit({ type: 'reactionRemoved', channel_id: 'c1', message_id: 'm1', tag: 't', fid: ME, count: 1 });
		f.emit({ type: 'typing', channel_id: 'c1', fid: BOB, until: 9 });
		f.emit({ type: 'presence', fid: BOB, status: 'idle' });
		f.emit({ type: 'readStateUpdated', state: { channel_id: 'c1', last_read_id: '05', mention_count: 0 } });
		expect(seen).toEqual([
			{ type: 'reaction.changed', conversationId: 'c1', messageId: 'm1', tag: 't', emoji: '👍', userId: BOB, added: true, count: 2 },
			{ type: 'reaction.changed', conversationId: 'c1', messageId: 'm1', tag: 't', userId: ME, added: false, count: 1 },
			{ type: 'typing', conversationId: 'c1', userId: BOB },
			{ type: 'presence', userId: BOB, presence: 'idle' },
			{ type: 'read.updated', conversationId: 'c1', lastReadId: '05', mentions: 0 }
		]);
	});

	it('who reacted: asks with the tag of the reaction it saw in the messages', async () => {
		const { b, f } = await signedIn();
		const chat = f.chatRef();
		chat.listMessages = async () => ({
			items: [textMessage('m1', 'c1', 'x', { reactions: [{ tag: 'tg', emoji: '👍', count: 2, me: true }] })],
			has_more_before: false,
			has_more_after: false
		});
		const page = await b.getMessages('c1', { limit: 40 });
		expect(page.messages[0].reactions).toEqual([{ emoji: '👍', userIds: [ME], count: 2, tag: 'tg', me: true }]);
		expect(await b.reactionUsers('c1', 'm1', '👍')).toEqual([ME, BOB]);
		expect(f.log).toContain('listReactors c1 m1 tg');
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
