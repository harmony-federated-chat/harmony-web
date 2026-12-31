// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Backend } from './backend';
import type { BackendEvent } from './types';
import type * as W from './wasm-api';
import { WasmBackend, type BrowserEnv } from './wasm';
import { fakeBrowser } from './owner.fake';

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

const session: W.WasmSession = { fid: ME, sessionId: 'sess-1', serverUrl: ORIGIN, end: async () => {} };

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
		body: { text, format: 'markdown', reply_to: null, silent: false, verification: 'currentVerified', attachments: [], sticker: null },
		...extra
	};
}

function thread(id: string, channel: string, extra: Partial<W.ChatThread> = {}): W.ChatThread {
	return {
		id,
		channel_id: channel,
		name: 'Plans',
		owner: BOB,
		archived: false,
		locked: false,
		auto_archive_minutes: 1440,
		last_activity_at: 5,
		message_count: 1,
		created_at: 4,
		mention_count: 0,
		...extra
	};
}

/** A fake harmony-wasm module that records what the backend asks of it. */
const signed = (fid: string, more: Partial<W.Profile> = {}): W.Profile => ({
	fid, display_name: 'Ann', avatar: 'a.h', bot: false, bio: 'Hi', banner: 'b.h', created_at: null,
	name_from_account: false, state: 'verified', problem: null, outdated: false, name_signed: true, to_confirm: null, ...more
});

function fake(opts: { saved?: boolean; offline?: boolean; expired?: boolean; hangs?: boolean; refused?: boolean } = {}) {
	const log: string[] = [];
	const saved = new Map<string, W.WasmSession>(opts.saved ? [['default', session]] : []);
	let onEvent: (e: W.ChatEvent) => void = () => {};
	let proofs: (string | null | undefined)[] = [];
	// What the store noted of an ended session, and who the server says ended it.
	const signedOut: { note?: boolean; by: W.SignedOutBy | null } = { by: null };
	// What the server says when asked whether the session goes on, and when it first said no.
	const server: { says: 'goesOn' | 'over' | 'nothing'; first?: number } = { says: 'goesOn' };
	const chat: Partial<W.WasmChat> = {
		keysFree: async () => {},
		waiting: async () => ({ keysInUse: false, sends: [] }),
		held: async (channel) => (channel === 'ch1' ? { fid: BOB, session_id: 's', reason: 'unapproved' } : null),
		fid: ME,
		sessionId: 'sess-1',
		close: async () => void log.push('close'),
		logout: async () => {
			if (opts.offline) throw new Error('offline');
			log.push('logout');
		},
		signOut: async () => {
			if (opts.hangs) await new Promise(() => {});
			if (opts.offline) throw new Error('offline');
			log.push('signOut');
			return 'revoked';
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
		allMembers: async () => [
			{ community_id: 'g1', fid: ME, roles: [] },
			{ community_id: 'g1', fid: BOB, roles: ['r1'] }
		],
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
				attachments: draft.attachments ?? [],
				sticker: draft.sticker ?? null
			}
		}),
		editMessage: async (c, m, t) => (log.push(`editMessage ${c} ${m} ${t}`), []),
		deleteMessage: async (c, m) => void log.push(`deleteMessage ${c} ${m}`),
		addReaction: async (c, m, e) => (log.push(`addReaction ${c} ${m} ${e}`), []),
		removeReaction: async (c, m, e) => void log.push(`removeReaction ${c} ${m} ${e}`),
		listReactors: async (c, m, tag) => {
			log.push(`listReactors ${c} ${m} ${tag}`);
			return [ME, BOB];
		},
		uploadAttachment: async (c, name, mime, data) => {
			log.push(`uploadAttachment ${c} ${name} ${mime} ${data.length}`);
			return { id: 'a1', name, mime, size: data.length, width: null, height: null, key: 'k' };
		},
		fileLimit: (channel) => (channel === 'c1' ? { bytes: 1000, megabytes: 1 } : { bytes: 26_208_000, megabytes: 25 }),
		downloadAttachment: async (channel, a) => {
			log.push(`downloadAttachment ${channel} ${a.id}`);
			return new Uint8Array([1, 2, 3]);
		},
		listThreads: async (c, before) => {
			log.push(`listThreads ${c} ${before ?? ''}`);
			return [thread('t1', c)];
		},
		startThread: async (c, m, name) => {
			log.push(`startThread ${c} ${m} ${name}`);
			return thread('t2', c, { name, origin_message_id: m });
		},
		createForumPost: async (c, title, draft) => {
			log.push(`createForumPost ${c} ${title} ${draft.text} ${draft.client_ref}`);
			return thread('t3', c, { name: title });
		},
		sendThreadMessage: async (c, t, draft) => {
			log.push(`sendThreadMessage ${c} ${t} ${draft.text}`);
			return textMessage('tm1', c, draft.text ?? '', { thread_id: t });
		},
		updateThread: async (c, t, patch) => {
			log.push(`updateThread ${c} ${t} ${JSON.stringify(patch)}`);
			return thread(t, c, { ...patch });
		},
		deleteThread: async (c, t) => void log.push(`deleteThread ${c} ${t}`),
		markThreadRead: async (c, t, m) => void log.push(`markThreadRead ${c} ${t} ${m}`),
		threadReadPositions: async (c, t) => {
			log.push(`threadReadPositions ${c} ${t}`);
			return [{ fid: BOB, last_read_id: 'tm1' }];
		},
		participantChanges: async () => [{ at: 5, added: ['cleo@c.example'], removed: [BOB] }],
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
		getProfile: async (fid) => ({ ...signed(fid), fid, display_name: null, avatar: fid === BOB ? 'img-bob' : null, bot: false, bio: null, banner: null, created_at: null }),
		downloadActorImage: async (fid, id) => {
			log.push(`downloadActorImage ${fid} ${id}`);
			return new Uint8Array([9]);
		},
		listEmoji: async (c) => (log.push(`listEmoji ${c}`), [{ id: 'e1', community_id: c, name: 'party', animated: false }]),
		createEmoji: async (c, name, mime, data) => (log.push(`createEmoji ${c} ${name} ${mime} ${data.length}`), { id: 'e2', community_id: c, name, animated: false }),
		renameEmoji: async (c, id, name) => (log.push(`renameEmoji ${c} ${id} ${name}`), { id, community_id: c, name, animated: false }),
		deleteEmoji: async (c, id) => void log.push(`deleteEmoji ${c} ${id}`),
		listStickers: async (c) => (log.push(`listStickers ${c}`), [{ id: 's1', community_id: c, name: 'wave', description: null, animated: true }]),
		createSticker: async (c, name, description, mime, data) => (
			log.push(`createSticker ${c} ${name} ${description} ${mime} ${data.length}`),
			{ id: 's2', community_id: c, name, description, animated: false }
		),
		updateSticker: async (c, id, name, description) => (
			log.push(`updateSticker ${c} ${id} ${name} ${description}`),
			{ id, community_id: c, name, description: description || null, animated: false }
		),
		deleteSticker: async (c, id) => void log.push(`deleteSticker ${c} ${id}`),
		downloadImage: async (scope, id) => {
			log.push(`downloadImage ${scope} ${id}`);
			return new Uint8Array([8]);
		},
		createInvite: async () => ({ code: 'abc' }),
		previewInviteOn: async (domain, code) => {
			log.push(`previewInviteOn ${domain} ${code}`);
			return { kind: 'community', community: { id: 'fx', name: 'Elsewhere', description: 'Far away', member_count: 3 }, inviter: { fid: 'zed@a.example', display_name: 'Zed' } };
		},
		acceptDmInvite: async (domain, code) => {
			log.push(`acceptDmInvite ${domain} ${code}`);
			return { id: 'dx', type: 'dm', recipients: ['zed@a.example'] };
		},
		acceptInviteOn: async (domain, code) => {
			log.push(`acceptInviteOn ${domain} ${code}`);
			return { community: { id: 'fx', name: 'Elsewhere', host: domain } };
		},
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
			record_count: 4,
			needs_new_way: false,
			waits_for_key: false,
			foreign: false,
			old: []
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
			return { keys: 5, skipped: 0 };
		},
		restoreWithRecoveryCode: async (code) => {
			log.push(`restoreWithRecoveryCode ${code}`);
			return { keys: 6, skipped: 2 };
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
					save: () => 'saved-step-up',
					matchesState: () => true,
					finish: (url) => `proof-of-${url}`
				};
			},
			restore: () => ({
				authorizeUrl: '',
				save: () => 'saved-step-up',
				matchesState: (query) => query.endsWith('state=y'),
				finish: (url) => `proof-of-${url}`
			})
		},
		WebKeyStore: {
			open: async () => ({
				load: async (name) => saved.get(name),
				save: async (name, s) => {
					saved.set(name, s);
					signedOut.note = false;
				},
				remove: async (name, sessionId) => {
					log.push(`remove ${name} ${sessionId}`);
					saved.delete(name);
					signedOut.note = false;
				},
				checkEnded: async (name) => {
					log.push(`ask ${server.says}`);
					if (server.says === 'nothing') return 'unknown';
					signedOut.note = server.says === 'over';
					if (server.says === 'goesOn') return 'goesOn';
					server.first ??= Date.now();
					if (Date.now() - server.first < 30_000) return 'ended';
					saved.delete(name);
					return 'deleted';
				},
				ended: async () => (signedOut.note ? signedOut.by : undefined),
				sweep: async () => void log.push('sweep'),
				saveCertificate: async (name, pem) => void log.push(`saveCertificate ${name} ${pem}`)
			})
		},
		ChatClient: {
			start: async (_store, s, cb, status) => {
				log.push(`ChatClient.start ${s.sessionId}`);
				if (status !== 'online') log.push(`ChatClient.start status ${status}`);
				if (opts.expired) throw named('SessionExpired');
				// Revoked, or something in between that refuses.
				if (server.says === 'over' || opts.refused) throw named('SessionRefused');
				onEvent = cb;
				return chat as W.WasmChat;
			}
		},
		DeviceSignIn: { start: async () => Promise.reject(new Error('not faked')) },
		oneTimeLink: () => '',
		qrCode: () => null,
		markdownPlainText: (text, names) => text.replace(/<@([^>]+)>/g, (_m, f: string) => '@' + (names?.[f] ?? f)),
		blockingRule: () => undefined,
		flaggingRule: () => undefined,
		parseMarkdown: (text) => JSON.stringify([{ t: 'paragraph', c: [{ t: 'text', v: text }] }]),
		exportFileName: (fid) => `export-${fid}.tar.gz`,
		webAuthnPrfProvider: () => ({ register: async () => ({}), evaluate: async () => new Uint8Array(32) })
	};
	return {
		mod,
		signedOut,
		server,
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

function env(tabs?: BrowserEnv['tabs']) {
	const storage = memoryStorage();
	const kept = memoryStorage();
	const visited: string[] = [];
	const popups: string[] = [];
	const e: BrowserEnv = {
		origin: ORIGIN,
		storage,
		kept,
		navigate: (url) => void visited.push(url),
		confirmInPopup: async (url) => {
			popups.push(url);
			return `${ORIGIN}/auth/callback?code=x&state=y`;
		},
		fetch: async () => new Response('{}', { status: 404 }),
		tabs,
		reload: () => void visited.push('reload')
	};
	return { env: e, storage, kept, visited, popups };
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

	it('starts the client with the status chosen on this device', async () => {
		vi.stubGlobal('localStorage', { getItem: (k: string) => (k === `harmony.status.${ME}` ? 'offline' : null) });
		const f = fake({ saved: true });
		await new WasmBackend(f.mod, env().env).getAuthStatus();
		expect(f.log).toContain('ChatClient.start status invisible');
		vi.unstubAllGlobals();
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
		expect(await b.logout()).toBe('revoked');
		expect(f.log.filter((l) => l === 'signOut' || l === 'close')).toEqual(['signOut', 'close']);
		expect(f.log).toContain('remove default sess-1');
		expect(f.saved.has('default')).toBe(false);
		expect(await b.getAuthStatus()).toEqual({ authenticated: false });
	});

	it('clears what no session needs at a start', async () => {
		const f = fake();
		await new WasmBackend(f.mod, env().env).getAuthStatus();
		expect(f.log).toContain('sweep');
	});

	it('deletes the keys before it talks to the server, and does not wait for long', async () => {
		vi.useFakeTimers();
		try {
			const f = fake({ saved: true, hangs: true });
			const b = new WasmBackend(f.mod, env().env);
			await b.getAuthStatus();
			let done = false;
			void b.logout(() => new Promise(() => {})).then(() => (done = true));
			await vi.advanceTimersByTimeAsync(0);
			expect(f.log).toContain('remove default sess-1');
			await vi.advanceTimersByTimeAsync(12_000);
			expect(done).toBe(true);
			expect(f.log).toContain('close');
		} finally {
			vi.useRealTimers();
		}
	});

	it('takes the push registration away while the session still works', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		await b.logout(async () => {
			await b.listCommunities();
			f.log.push('push');
		});
		expect(f.log.filter((l) => ['push', 'signOut', 'close'].includes(l))).toEqual(['push', 'signOut', 'close']);
	});

	// S6: the microphone and camera must not stay on for as long as the sign-out takes.
	it.each(['answered', 'refused', 'silent'])('leaves a call before anything is waited for (%s)', async (leave) => {
		vi.useFakeTimers();
		try {
			const f = fake({ saved: true });
			const b = new WasmBackend(f.mod, env().env);
			await b.getAuthStatus();
			const voice = {
				leave: () => {
					f.log.push('leave');
					if (leave === 'refused') return Promise.reject(new Error('gone'));
					return leave === 'silent' ? new Promise<void>(() => {}) : Promise.resolve();
				}
			};
			(b as unknown as { voiceEngine: unknown }).voiceEngine = voice;
			const done = b.logout(async () => void f.log.push('push'));
			expect(f.log).toContain('leave');
			await vi.advanceTimersByTimeAsync(5_000);
			await done;
			expect(f.log.filter((l) => ['leave', 'push', 'signOut'].includes(l))).toEqual(['leave', 'push', 'signOut']);
		} finally {
			vi.useRealTimers();
		}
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

	it('lists communities, their channels and members', async () => {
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

	it('refuses a message that a blocking content rule matches, naming the rule', async () => {
		const { b, f } = await signedIn();
		await b.listChannels('g1');
		(f.chatRef() as unknown as { contentRules: () => Promise<unknown> }).contentRules = async () => ({ version: 1, rules: [] });
		f.mod.blockingRule = (_r, text) => (text.includes('buy') ? 'No ads' : undefined);
		await expect(b.sendMessage('c1', { content: 'buy now', nonce: 'n' })).rejects.toThrow('Blocked by the community rule "No ads". Change the message and send it again.');
		expect(f.log.some((l) => l.startsWith('sendMessage'))).toBe(false);
		await expect(b.sendMessage('c1', { content: 'hello', nonce: 'n' })).resolves.toBeTruthy();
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

	it('names the host of a community in its invite link, not the page the person is on', async () => {
		const { b, f } = await signedIn();
		(f.chatRef() as unknown as { getCommunity: (id: string) => Promise<unknown> }).getCommunity = async (id) => ({
			community: { id, name: 'Elsewhere', host: id === 'fx' ? 'a.example:8443' : 'chat.example' },
			channels: [],
			roles: []
		});
		await b.listChannels('g1');
		await b.listChannels('fx');
		expect(b.inviteLink('g1', 'abc')).toBe(`${ORIGIN}/invite/abc`);
		expect(b.inviteLink('fx', 'abc')).toBe('https://a.example:8443/invite/abc');
	});

	it('previews and joins an invite of another server on that server', async () => {
		const { b, f } = await signedIn();
		expect(await b.getInvite('k9', 'a.example:8443')).toEqual({
			code: 'k9', kind: 'community', communityName: 'Elsewhere', memberCount: 3, inviterName: 'Zed', communityId: 'fx', description: 'Far away', host: 'a.example:8443'
		});
		// Looking at the link joins nothing and opens no connection to that server.
		expect(f.log.filter((l) => /nvite|connectHost/.test(l))).toEqual(['previewInviteOn a.example:8443 k9']);
		const joined = await b.acceptInvite('k9', 'a.example:8443');
		expect(joined.id).toBe('fx');
		expect(f.log).toContain('previewInviteOn a.example:8443 k9');
		expect(f.log).toContain('acceptInviteOn a.example:8443 k9');
	});

	it('accepts a personal invite on its own server: the home one, or the one the link names', async () => {
		const { b, f } = await signedIn();
		expect((await b.acceptDmInvite('d7')).id).toBe('dx');
		expect((await b.acceptDmInvite('d8', 'a.example:8443')).id).toBe('dx');
		expect(f.log).toContain('acceptDmInvite chat.example d7');
		expect(f.log).toContain('acceptDmInvite a.example:8443 d8');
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

	/** A group `g` whose `bob` presents a persona, checked once `checked` is called. */
	async function presenting() {
		const { b, f } = await signedIn();
		const asked: (() => void)[] = [];
		f.chatRef().verifyPersona = async (cert) => {
			await new Promise<void>((r) => asked.push(r));
			return { pid: 'owl', display_name: cert as string, bio: 'Hoots.', avatar: null, banner: null };
		};
		const seen: BackendEvent[] = [];
		b.subscribe((e) => seen.push(e));
		const channel = (id: string, name: string) => ({ id, type: 'group_dm', recipients: [ME, BOB], personas: { [BOB]: name } }) as unknown as W.Channel;
		const settle = async () => {
			await new Promise((r) => setTimeout(r, 0));
		};
		return { b, f, seen, asked, channel, settle };
	}

	it('tells nothing of a conversation before the persona there is checked, and in order', async () => {
		const { f, seen, asked, channel, settle } = await presenting();
		f.emit({ type: 'dmCreated', channel: channel('g', 'Night Owl') });
		f.emit({ type: 'messageCreated', message: textMessage('m1', 'g', 'hi') });
		f.emit({ type: 'dmUpdated', channel: channel('g', 'Barn Owl') });
		// Another conversation is not held up.
		f.emit({ type: 'messageDeleted', channel_id: 'c1', id: 'x' });
		await settle();
		expect(seen.map((e) => e.type)).toEqual(['message.deleted']);
		asked.shift()!();
		await settle();
		expect(seen.map((e) => e.type)).toEqual(['message.deleted', 'conversation.created', 'message.created']);
		asked.shift()!();
		await settle();
		const last = seen.at(-1) as Extract<BackendEvent, { type: 'conversation.personas' }>;
		expect(last).toMatchObject({ type: 'conversation.personas', memberIds: [ME, BOB], personas: { [BOB]: { displayName: 'Barn Owl', bio: 'Hoots.' } } });
	});

	it('never shows the account for a persona it cannot check', async () => {
		const { b, f, seen, channel, settle } = await presenting();
		const unchecked = { [BOB]: { pid: '', unchecked: true } };
		let answer: () => Promise<unknown> = async () => ({ unchecked: true, unknown: false });
		f.chatRef().verifyPersona = (async () => answer()) as never;
		const raw = channel('g', 'Night Owl');
		const read = async () => {
			f.chatRef().acceptDmRequest = (async () => raw) as never;
			return (await b.acceptDmRequest('g')).personas;
		};
		expect(await read()).toEqual(unchecked);
		answer = async () => Promise.reject(new Error('down'));
		f.emit({ type: 'dmCreated', channel: raw });
		await settle();
		expect(seen.at(-1)).toMatchObject({ type: 'conversation.created', conversation: { personas: unchecked } });
		// Verified once: it stays while the certificates are not known, with its banner.
		const owl = { [BOB]: { pid: 'owl', displayName: 'Owl', banner: 'img9' } };
		answer = async () => ({ pid: 'owl', display_name: 'Owl', bio: null, avatar: null, banner: 'img9' });
		expect(await read()).toEqual(owl);
		answer = async () => ({ unchecked: true, unknown: true });
		expect(await read()).toEqual(owl);
		answer = async () => ({ unchecked: true, unknown: false });
		expect(await read()).toEqual(unchecked);
		// Only one that is over shows the account.
		answer = async () => null;
		expect(await read()).toBeUndefined();
	});

	it('goes on with a conversation after a check that fails', async () => {
		const { f, seen, channel, settle } = await presenting();
		f.chatRef().verifyPersona = async () => Promise.reject(new Error('down'));
		f.emit({ type: 'dmCreated', channel: channel('g', 'Night Owl') });
		f.emit({ type: 'messageDeleted', channel_id: 'g', id: 'm1' });
		await settle();
		expect(seen.map((e) => e.type)).toEqual(['conversation.created', 'message.deleted']);
	});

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

	it("tells the file limit of the conversation's server", async () => {
		const { b } = await signedIn();
		expect(b.fileLimit('c1')).toEqual({ bytes: 1000, megabytes: 1 });
	});

	it('says in words that the server found a file too large', async () => {
		const { b, f } = await signedIn();
		const refusal = (message: string) => () => Promise.reject(Object.assign(new Error(message), { status: 413 }));
		const upload = () => b.uploadAttachment('c1', new File(['abc'], 'a.txt'));
		f.chatRef().uploadAttachment = refusal('PayloadTooLarge (413): the attachment is too large');
		await expect(upload()).rejects.toThrow('That file is larger than this server takes.');
		f.chatRef().uploadAttachment = refusal('QuotaExceeded (413): full');
		await expect(upload()).rejects.toThrow('QuotaExceeded');
	});

	it('sends attachments, pages around a message and tells who reacted', async () => {
		const { b, f } = await signedIn();
		const a = await b.uploadAttachment('c1', new File(['abc'], 'a.txt', { type: 'text/plain' }));
		expect(a).toMatchObject({ id: 'a1', name: 'a.txt', size: 3, mime: 'text/plain' });
		expect(f.log).toContain('uploadAttachment c1 a.txt text/plain 3');
		const sent = await b.sendMessage('c1', { content: '', attachments: [a], nonce: 'n' });
		expect(sent.attachments).toMatchObject([{ id: 'a1', name: 'a.txt' }]);
		const blob = await b.downloadAttachment('c1', sent.attachments[0]);
		expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
		expect(f.log).toContain('downloadAttachment c1 a1');
	});

	it('lists how the people of a group DM changed', async () => {
		const { b } = await signedIn();
		expect(await b.participantChanges('d1')).toEqual([{ at: 5, added: ['cleo@c.example'], removed: [BOB] }]);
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

	it('lists, starts, updates and deletes threads, and reads and writes their messages as a conversation', async () => {
		const { b, f } = await signedIn();
		const list = await b.threads('c1', 77);
		expect(list).toMatchObject([{ id: 't1', channelId: 'c1', name: 'Plans', ownerId: BOB, lastActivity: 5 }]);
		expect(f.log).toContain('listThreads c1 77');
		const started = await b.startThread('c1', 'm1', 'Ideas');
		expect(started).toMatchObject({ id: 't2', name: 'Ideas', origin: 'm1' });
		const post = await b.createForumPost('c1', 'Question', { content: 'How?', nonce: 'n' });
		expect(post.id).toBe('t3');
		expect(f.log).toContain('createForumPost c1 Question How? n');
		// The thread's id is the conversation: messages are written to it and marked read in it.
		const sent = await b.sendMessage('t2', { content: 'in the thread', nonce: 'n' });
		expect(sent).toMatchObject({ conversationId: 't2', inThread: true, content: 'in the thread' });
		expect(f.log).toContain('sendThreadMessage c1 t2 in the thread');
		await b.markRead('t2', 'tm1');
		expect(f.log).toContain('markThreadRead c1 t2 tm1');
		await b.editMessage('t2', 'tm1', 'edited');
		expect(f.log).toContain('editMessage c1 tm1 edited');
		expect(await b.loadReadReceipts('t2')).toMatchObject([{ user: BOB, upTo: 'tm1' }]);
		expect(f.log).toContain('threadReadPositions c1 t2');
		const updated = await b.updateThread('c1', 't2', { name: 'New', locked: true });
		expect(updated).toMatchObject({ id: 't2', name: 'New', locked: true });
		await b.deleteThread('c1', 't2');
		expect(f.log).toContain('deleteThread c1 t2');
	});

	it('maps thread events', async () => {
		const { b, f } = await signedIn();
		const seen: BackendEvent[] = [];
		b.subscribe((e) => seen.push(e));
		f.emit({ type: 'threadChanged', thread: thread('t1', 'c1', { last_read_id: 'x' }) });
		f.emit({ type: 'threadRemoved', channel_id: 'c1', thread_id: 't1' });
		f.emit({ type: 'threadReadState', thread_id: 't1', channel_id: 'c1', last_read_id: 'tm9', mention_count: 2 });
		expect(seen).toMatchObject([
			{ type: 'thread.changed', thread: { id: 't1', lastRead: 'x' } },
			{ type: 'thread.removed', channelId: 'c1', threadId: 't1' },
			{ type: 'thread.read', threadId: 't1', lastRead: 'tm9', mentions: 2 }
		]);
	});

	it('sends typing and presence, and marks read', async () => {
		const { b, f } = await signedIn();
		await b.sendTyping('c1');
		await b.setPresence('dnd');
		await b.setPresence('offline');
		await b.markRead('c1', '05');
		expect(f.log).toContain('sendTyping c1');
		expect(f.log).toContain('setPresence dnd');
		// The server knows no `offline`: what is shown as Invisible is sent as `invisible`.
		expect(f.log).toContain('setPresence invisible');
		expect(f.log).not.toContain('setPresence offline');
		expect(f.log).toContain('markRead c1 05');
	});

	it('counts unread from the read states and the last message of each channel', async () => {
		const { b } = await signedIn();
		expect(await b.getReadStates()).toEqual([{ conversationId: 'c1', lastReadId: '03', unread: 1, mentions: 2, newestId: expect.any(String) }]);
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

	it('lists the emoji and stickers of a community and loads their pictures', async () => {
		const { b, f } = await signedIn();
		expect(await b.listExpressions('g1')).toEqual({
			emoji: [{ id: 'e1', name: 'party', animated: false }],
			stickers: [{ id: 's1', name: 'wave', description: '', animated: true }]
		});
		expect((await b.loadPicture({ community: 'g1', expression: 'e1' }))?.size).toBe(1);
		expect(f.log).toContain('downloadImage g1 e1');
	});

	it('adds, renames and deletes emoji and stickers', async () => {
		const { b, f } = await signedIn();
		const png = new File([new Uint8Array([1, 2, 3])], 'p.png', { type: 'image/png' });
		expect(await b.createEmoji('g1', 'party', png)).toEqual({ id: 'e2', name: 'party', animated: false });
		await b.renameEmoji('g1', 'e2', 'party2');
		await b.deleteEmoji('g1', 'e2');
		expect((await b.createSticker('g1', 'wave', '', png)).id).toBe('s2');
		await b.createSticker('g1', 'hi', 'Says hi', png);
		await b.updateSticker('g1', 's2', 'wave2', 'Waves');
		await b.deleteSticker('g1', 's2');
		expect(f.log).toEqual(
			expect.arrayContaining([
				'createEmoji g1 party image/png 3',
				'renameEmoji g1 e2 party2',
				'deleteEmoji g1 e2',
				'createSticker g1 wave null image/png 3',
				'createSticker g1 hi Says hi image/png 3',
				'updateSticker g1 s2 wave2 Waves',
				'deleteSticker g1 s2'
			])
		);
	});

	it('sends a sticker as the message and reads one from a body', async () => {
		const { b } = await signedIn();
		const sent = await b.sendMessage('c1', { content: '', sticker: 's1', nonce: 'n' });
		expect(sent.sticker).toBe('s1');
		expect(sent.content).toBe('');
	});

	it('parses Markdown with the core and shows the text when that fails', async () => {
		const { b } = await signedIn();
		expect(b.parseMarkdown('hi')).toEqual([{ t: 'paragraph', c: [{ t: 'text', v: 'hi' }] }]);
	});

	it('gives the plain text of Markdown with the names of the people mentioned', async () => {
		const { b } = await signedIn();
		expect(b.plainText('hi <@bob> <@x>', { bob: 'Bob' })).toBe('hi @Bob @x');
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
			{ type: 'status', userId: BOB, status: { custom: null, activity: null } },
			{ type: 'read.updated', conversationId: 'c1', lastReadId: '05', mentions: 0 }
		]);
	});

	it('who reacted: asks with the tag of the reaction', async () => {
		const { b, f } = await signedIn();
		const chat = f.chatRef();
		chat.listMessages = async () => ({
			items: [textMessage('m1', 'c1', 'x', { reactions: [{ tag: 'tg', emoji: '👍', count: 2, me: true }] })],
			has_more_before: false,
			has_more_after: false
		});
		const page = await b.getMessages('c1', { limit: 40 });
		expect(page.messages[0].reactions).toEqual([{ emoji: '👍', userIds: [ME], count: 2, tag: 'tg', me: true }]);
		expect(await b.reactionUsers('c1', 'm1', 'tg')).toEqual([ME, BOB]);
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

	it('uses a confirmation that came back after the page was lost, once and for the same action', async () => {
		const f = fake({ saved: true });
		const e = env();
		const back = `${ORIGIN}/auth/callback?id_token=t&state=y`;
		e.env.confirmInPopup = (url) => {
			e.popups.push(url);
			return new Promise(() => {});
		};
		const lost = new WasmBackend(f.mod, e.env);
		await lost.getAuthStatus();
		void lost.approveDevice('sess-2');
		await vi.waitFor(() => expect(e.popups).toHaveLength(1));

		const callback = new WasmBackend(f.mod, e.env);
		expect(callback.isConfirmation(`${ORIGIN}/auth/callback?code=c&state=login`)).toBe(false);
		expect(callback.isConfirmation(`${ORIGIN}/auth/callback?error=access_denied&state=y`)).toBe(true);
		expect(callback.keepConfirmation(`${ORIGIN}/auth/callback?id_token=t&state=other`)).toBe(false);
		expect(callback.keepConfirmation(back)).toBe(true);

		const b = new WasmBackend(f.mod, e.env);
		await b.getAuthStatus();
		await b.approveDevice('sess-2');
		expect(f.proofs.at(-1)).toBe(`proof-of-${back}`);
		expect(e.popups, 'no second confirmation').toHaveLength(1);
		expect(e.kept.data.size).toBe(0);

		// Another action, or the same on something else, does not get it, nor does a late one.
		const comesBack = async (popups: number) => {
			void lost.approveDevice('sess-2');
			await vi.waitFor(() => expect(e.popups).toHaveLength(popups));
			callback.keepConfirmation(back);
		};
		await comesBack(2);
		void b.deleteBackup();
		await vi.waitFor(() => expect(e.popups).toHaveLength(3));
		await comesBack(4);
		void b.approveDevice('sess-3');
		await vi.waitFor(() => expect(e.popups).toHaveLength(5));
		await comesBack(6);
		const now = Date.now();
		const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 100_000);
		void b.approveDevice('sess-2');
		await vi.waitFor(() => expect(e.popups).toHaveLength(7));
		clock.mockRestore();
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

	// The client library says the same about both ("that recovery code or passkey is not right").
	const wrongKey = () => Promise.reject(Object.assign(new Error('that recovery code or passkey is not right'), { name: 'VaultKeyWrong' }));
	const CODE_TEXT = 'That recovery code is not right. Check it and try again.';
	const PASSKEY_TEXT = 'That passkey does not open the key backup.';

	it.each([
		['approveWithRecoveryCode', CODE_TEXT],
		['restoreWithRecoveryCode', CODE_TEXT],
		['approveWithPasskey', PASSKEY_TEXT],
		['restoreWithPasskey', PASSKEY_TEXT]
	] as const)('a wrong key of %s says which one it was', async (call, text) => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		Object.assign(f.chatRef() as unknown as Record<string, unknown>, { [call]: wrongKey });
		await expect(b[call]('AAAAA')).rejects.toThrow(text);
	});
});

describe('WasmBackend: signed out by another device', () => {
	const by = { session_id: 's-9', name: 'Phone', at: 7, reason: 'lost' as const };

	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	const start = async (opts: Parameters<typeof fake>[0] = {}) => {
		const f = fake({ saved: true, ...opts });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		return { f, b };
	};
	const kept = (f: ReturnType<typeof fake>) => f.saved.has('default');
	const again = (f: ReturnType<typeof fake>) => new WasmBackend(f.mod, env().env).getAuthStatus();

	it('a session revoked while the browser was closed: says who did it, and deletes the keys at the second answer', async () => {
		const f = fake({ saved: true });
		f.server.says = 'over';
		f.signedOut.by = by;
		const status = await again(f);
		expect(status).toMatchObject({ authenticated: false, signedOut: { name: 'Phone', at: 7, reason: 'lost' } });
		expect(status.ended).toMatch(/sign in again/i);
		expect(kept(f)).toBe(true);
		await vi.advanceTimersByTimeAsync(29_000);
		expect(kept(f)).toBe(true);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(kept(f)).toBe(false);
		// Also at the start after, when there is no session any more.
		expect(await again(f)).toMatchObject({ authenticated: false, signedOut: { name: 'Phone' } });
	});

	it('the second answer may come at a later start', async () => {
		const f = fake({ saved: true });
		f.server.says = 'over';
		f.server.first = Date.now() - 60_000;
		expect((await again(f)).ended).toMatch(/sign in again/i);
		expect(kept(f)).toBe(false);
	});

	it('a 401 that is not from the server is an error of the start, and deletes nothing', async () => {
		const f = fake({ saved: true, refused: true });
		f.server.says = 'nothing';
		await expect(again(f)).rejects.toMatchObject({ name: 'SessionRefused' });
		await vi.advanceTimersByTimeAsync(300_000);
		expect(kept(f)).toBe(true);
	});

	it('a lapsed date only makes it ask: no answer says "expired" and keeps the keys', async () => {
		const f = fake({ saved: true, expired: true });
		f.server.says = 'nothing';
		expect((await again(f)).ended).toMatch(/expired/i);
		await vi.advanceTimersByTimeAsync(300_000);
		expect(kept(f)).toBe(true);
		// The server is back, and says so twice.
		f.server.says = 'over';
		await vi.advanceTimersByTimeAsync(80_000);
		expect(kept(f)).toBe(false);
	});

	it('a wrong clock is named as such when the server accepts the session', async () => {
		const f = fake({ saved: true, expired: true });
		await expect(again(f)).rejects.toThrow(/clock/);
		await vi.advanceTimersByTimeAsync(300_000);
		expect(kept(f)).toBe(true);
	});

	for (const event of [
		{ type: 'sessionEnded', reason: 'gone' },
		{ type: 'signedOut', by },
		{ type: 'closed', reason: '4004' }
	] as const) {
		it(`${event.type} with the page open deletes the keys at the second answer only`, async () => {
			const { f, b } = await start();
			const events: { type: string }[] = [];
			b.subscribe((e) => events.push(e));
			f.server.says = 'over';
			f.emit(event);
			await vi.advanceTimersByTimeAsync(25_000);
			expect(kept(f)).toBe(true);
			expect(events.map((e) => e.type)).toContain(event.type === 'signedOut' ? 'signed.out' : 'session.ended');
			await vi.advanceTimersByTimeAsync(15_000);
			expect(kept(f)).toBe(false);
		});
	}

	it('says that the session ended although the first question got no answer', async () => {
		const { f, b } = await start();
		const events: { type: string }[] = [];
		b.subscribe((e) => events.push(e));
		f.server.says = 'nothing';
		f.emit({ type: 'closed', reason: '4004' });
		await vi.advanceTimersByTimeAsync(1_000);
		expect(events).toEqual([]);
		f.server.says = 'over';
		await vi.advanceTimersByTimeAsync(200_000);
		expect(kept(f)).toBe(false);
		expect(events.map((e) => e.type)).toEqual(['session.ended']);
	});

	it('leaves the page for the sign-in and says once what was left to say', async () => {
		const e = env();
		const b = new WasmBackend(fake().mod, e.env);
		b.leavePage('Signed out.');
		expect(e.visited).toEqual([`${ORIGIN}/login`]);
		expect(b.takeNote()).toBe('Signed out.');
		expect(b.takeNote()).toBeNull();
	});

	it('a closed gateway alone ends nothing', async () => {
		const { f, b } = await start();
		const events: { type: string }[] = [];
		b.subscribe((e) => events.push(e));
		f.emit({ type: 'closed', reason: 'x' });
		f.emit({ type: 'sessionEnded', reason: 'a proxy' });
		f.emit({ type: 'closed', reason: 'x' });
		await vi.advanceTimersByTimeAsync(300_000);
		expect(kept(f)).toBe(true);
		expect(events.map((e) => e.type)).toEqual(['session.ended']);
	});

	it('passes on the events of the sign-out, the pending keys and the backup', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		const got: unknown[] = [];
		b.subscribe((e) => got.push(e));
		f.emit({ type: 'signedOut', by });
		f.emit({ type: 'signOutsPending', sessions: ['a'] });
		f.emit({
			type: 'backupChanged',
			status: {
				exists: false, this_device_holds_key: false, has_recovery_code: false, has_passkey: false, record_count: 0,
				needs_new_way: true, waits_for_key: false, foreign: false,
				old: [{ vault_id: 'v1', frozen_at: 3, record_count: 2, has_recovery_code: true, has_passkey: false, finished: true, goes_at: 9, read: null }]
			}
		});
		expect(got).toEqual([
			{ type: 'signed.out', by: { name: 'Phone', at: 7, reason: 'lost' } },
			{ type: 'signouts.pending', sessions: ['a'] },
			{
				type: 'backup.changed',
				status: expect.objectContaining({
					needsNewWay: true,
					old: [{ id: 'v1', frozenAt: 3, records: 2, hasRecoveryCode: true, hasPasskey: false, finished: true, goesAt: 9, read: null }]
				})
			}
		]);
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
			records: 4,
			needsNewWay: false,
			waitsForKey: false,
			foreign: false,
			old: []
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

	it('still hands over the code or passkey it made when the keys cannot be backed up just then', async () => {
		const { f, b } = await signedIn();
		f.chatRef().backUpKeys = async () => Promise.reject(new Error('offline'));
		expect(await b.createRecoveryCode()).toBe('ABCD-EFGH');
		expect(await b.addBackupPasskey()).toMatchObject({ id: 'w3' });
	});

	it('removes a wrapper, backs up and restores', async () => {
		const { f, b } = await signedIn();
		await b.removeBackupWrapper('w2');
		expect(await b.backUpKeys()).toBe(2);
		expect(await b.restoreWithPasskey()).toEqual({ keys: 5, skipped: 0 });
		expect(await b.restoreWithRecoveryCode('CODE')).toEqual({ keys: 6, skipped: 2 });
		expect(f.log).toEqual(
			expect.arrayContaining(['removeVaultWrapper w2', 'restoreWithPasskey', 'restoreWithRecoveryCode CODE'])
		);
	});
});

describe('WasmBackend: a client that stops', () => {
	const never = () => new Promise<never>(() => {});

	async function started() {
		const f = fake({ saved: true });
		const e = env();
		let back = () => {};
		let crash = () => {};
		e.env.onBack = (listener) => void (back = listener);
		e.env.onCrash = (listener) => void (crash = listener);
		const b = new WasmBackend(f.mod, e.env);
		await b.getAuthStatus();
		const told: unknown[] = [];
		let does = true;
		b.watchStuck((trace) => (told.push(trace), does));
		const chat = (b as unknown as { chat: W.WasmChat }).chat;
		chat.keysFree = async () => {};
		chat.waiting = async () => ({ keysInUse: true, sends: [] });
		vi.useFakeTimers();
		return { b, chat, told, back: () => back(), crash: () => crash(), refuse: (v: boolean) => (does = !v) };
	}
	afterEach(() => void vi.useRealTimers());

	it('is told of when it does not answer after a break', async () => {
		const t = await started();
		t.back();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(t.told).toEqual([]);
		t.chat.keysFree = never;
		t.back();
		await vi.advanceTimersByTimeAsync(9_500);
		expect(t.told).toEqual([]);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(t.told).toEqual([{ why: 'back', client: { keysInUse: true, sends: [] } }]);
	});

	it('is told of at once when it crashed, and again while nothing is done', async () => {
		const t = await started();
		t.chat.waiting = never;
		t.refuse(true);
		t.crash();
		t.crash();
		await vi.advanceTimersByTimeAsync(1_500);
		expect(t.told).toEqual([{ why: 'crash', client: undefined }]);
		t.refuse(false);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(t.told).toHaveLength(2);
	});

	it('is told of when a send waits for the keys, not when it waits for the server', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const t = await started();
		t.chat.sendMessage = never;
		t.chat.waiting = async () => ({ keysInUse: false, sends: [{ ms: 10_000, at: 'post', here: 10_000 }] });
		void t.b.sendMessage('ch1', { content: 'hi', nonce: 'n' } as never);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(t.told).toEqual([]);
		// Each send has waited only a moment.
		const wait = (here: number) => ({ keysInUse: true, sends: [{ ms: 12_000, at: 'keys', here }] });
		t.chat.waiting = async () => wait(300);
		void t.b.sendMessage('ch1', { content: 'hi', nonce: 'n' } as never);
		await vi.advanceTimersByTimeAsync(20_000);
		expect(t.told).toEqual([]);
		t.chat.waiting = async () => wait(10_000);
		await vi.advanceTimersByTimeAsync(2_000);
		expect(t.told).toEqual([{ why: 'send', client: wait(10_000) }]);
		warn.mockRestore();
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
		const ready = { ...waiting, state: 'ready' as const, pending: undefined, body: { text: 'now', format: 'markdown', reply_to: null, silent: false, verification: 'currentVerified', attachments: [], sticker: null } };
		const chat = (b as unknown as { chat: W.WasmChat }).chat;
		chat.listMessages = async () => ({ items: [ready], has_more_before: false, has_more_after: false });
		f.emit({ type: 'keysUpdated' });
		await new Promise((r) => setTimeout(r));
		// Late: it is nothing new, so it is neither counted nor notified.
		expect(seen.at(-1)).toMatchObject({ type: 'message.created', message: { id: 'm1', content: 'now' }, late: true });
		// Once readable, it is not asked for again.
		seen.length = 0;
		f.emit({ type: 'keysUpdated' });
		await new Promise((r) => setTimeout(r));
		expect(seen.filter((e) => e.type !== 'readers.changed')).toEqual([]);
	});

	it('reads a page again when keys came while it was on its way, and what waits when the app is back', async () => {
		const f = fake({ saved: true });
		const e = env();
		let back = () => {};
		e.env.onBack = (listener) => void (back = listener);
		const b = new WasmBackend(f.mod, e.env);
		await b.getAuthStatus();
		const waiting: W.ChatMessage = { id: 'm1', channel_id: 'c1', author: BOB, session_id: 's', created_at: 1, edited: false, thread_id: null, state: 'pending', pending: 'verify' };
		const ready = { ...waiting, state: 'ready' as const, pending: undefined, body: { text: 'now', format: 'markdown', reply_to: null, silent: false, verification: 'currentVerified', attachments: [], sticker: null } };
		const page = (m: W.ChatMessage) => ({ items: [m], has_more_before: false, has_more_after: false });
		const chat = (b as unknown as { chat: W.WasmChat }).chat;
		const seen: BackendEvent[] = [];
		b.subscribe((x) => seen.push(x));
		const now = { type: 'message.created', message: { id: 'm1', content: 'now' }, late: true };

		// The page was read before the keys came, and gets here after the news of them.
		let answer!: (p: W.MessagePage) => void;
		chat.listMessages = () => new Promise((r) => (answer = r));
		const listed = b.getMessages('c1', { limit: 50 });
		f.emit({ type: 'keysUpdated' });
		chat.listMessages = async () => page(ready);
		answer(page(waiting));
		expect((await listed).messages[0].waiting).toBe(true);
		await new Promise((r) => setTimeout(r));
		expect(seen.at(-1)).toMatchObject(now);

		// Nothing tells of keys any more: the way back into the app is a reason to look.
		chat.listMessages = async () => page(waiting);
		await b.getMessages('c1', { limit: 50 });
		seen.length = 0;
		chat.listMessages = async () => page(ready);
		back();
		await new Promise((r) => setTimeout(r));
		expect(seen.at(-1)).toMatchObject(now);
	});
});

describe('WasmBackend: sessions, account, profile, status', () => {
	/** A signed-in backend whose chat client also has `extra`. */
	async function signedIn(extra: Partial<W.WasmChat> = {}) {
		const f = fake({ saved: true });
		Object.assign(f.chatRef(), extra);
		const e = env();
		const b = new WasmBackend(f.mod, e.env);
		await b.getAuthStatus();
		return { f, e, b };
	}
	const record = (id: string, extra: Partial<W.SessionRecord> = {}): W.SessionRecord => ({
		id,
		session_id: `s-${id}`,
		issued_at: 1_000,
		last_seen_at: 2_000,
		client_hint: 'Phone',
		current: false,
		...extra
	});

	it('says who can read a channel, and nothing when that is not known', async () => {
		const { b } = await signedIn({ channelReaders: async (c) => (c === 'c1' ? [ME, BOB] : undefined) });
		expect(await b.channelReaders('c1')).toEqual([ME, BOB]);
		expect(await b.channelReaders('c2')).toBeNull();
	});

	it('lists sessions as the desktop does (device, session id as location, seconds to ms)', async () => {
		const { b } = await signedIn({
			listSessions: async () => [record('a', { current: true }), record('b', { client_hint: null, session_id: null })]
		});
		expect(await b.listSessions()).toEqual([
			{ id: 'a', sessionId: 's-a', device: 'Phone', location: 's-a', createdAt: 1_000_000, lastSeenAt: 2_000_000, current: true },
			{ id: 'b', device: 'Unknown device', location: 'not activated', createdAt: 1_000_000, lastSeenAt: 2_000_000, current: false }
		]);
	});

	it('signs out one device by its session, and one that never activated the old way', async () => {
		const { b, f } = await signedIn({
			signOutDevice: async (session) => {
				f.log.push(`signOutDevice ${session}`);
				return 'pending';
			},
			revokeSession: async (id) => void f.log.push(`revokeSession ${id}`)
		});
		const at = { device: 'Phone', location: '', createdAt: 0, lastSeenAt: 0, current: false };
		expect(await b.signOutDevice({ ...at, id: 'a', sessionId: 's-a' })).toBe('pending');
		expect(await b.signOutDevice({ ...at, id: 'b' })).toBe('no_key');
		expect(f.log).toEqual(expect.arrayContaining(['signOutDevice s-a', 'revokeSession b']));
	});

	it('signs out the others through the step-up popup when asked', async () => {
		const proofs: (string | null | undefined)[] = [];
		const { b, e } = await signedIn({
			signOutOthers: async (proof) => {
				proofs.push(proof);
				if (!proof) throw named('StepUpRequired', { nonce: 'n1' });
				return { count: 3, key: 'revoked' };
			}
		});
		expect(await b.signOutOthers()).toEqual({ count: 3, key: 'revoked' });
		expect(e.popups).toEqual(['https://idp/step-up']);
		expect(proofs).toEqual([undefined, `proof-of-${ORIGIN}/auth/callback?code=x&state=y`]);
	});

	it('reports lost devices after the confirmation, with the same choices', async () => {
		const calls: unknown[] = [];
		const { b, e } = await signedIn({
			approvedThrough: async (sessions) => [
				{ session_id: `${sessions[0]}-child`, approved_at: 5, by_backup: true, current: false }
			],
			reportLost: async (lost, keep, proof) => {
				calls.push([lost, keep, proof]);
				if (!proof) throw named('StepUpRequired', { nonce: 'n1' });
				return { key: 'revoked', sessions: ['x', 'y'], backup: 'needs_new_way' };
			}
		});
		expect(await b.approvedThrough(['x'])).toEqual([
			{ sessionId: 'x-child', approvedAt: 5, byBackup: true, current: false }
		]);
		expect(await b.reportLost(['x'], ['z'])).toEqual({ key: 'revoked', sessions: ['x', 'y'], backup: 'needs_new_way' });
		expect(e.popups).toEqual(['https://idp/step-up']);
		expect(calls.map((c) => (c as unknown[]).slice(0, 2))).toEqual([
			[['x'], ['z']],
			[['x'], ['z']]
		]);
	});

	it('replaces the backup key, and says in plain words when this device lacks it', async () => {
		const { b } = await signedIn({
			replaceBackupKey: async () => {
				throw named('BackupKeyMissing');
			}
		});
		await expect(b.replaceBackupKey()).rejects.toThrow('has not reached this device yet');
	});

	it('says whether the server takes keys away, and remakes the backup after the confirmation', async () => {
		const { b, e } = await signedIn({
			takesRevocations: async () => false,
			remakeBackup: async (proof) => {
				if (!proof) throw named('StepUpRequired', { nonce: 'n1' });
				return 'AAAA-BBBB';
			}
		});
		expect(await b.takesRevocations()).toBe(false);
		expect(await b.remakeBackup()).toBe('AAAA-BBBB');
		expect(e.popups).toEqual(['https://idp/step-up']);
	});

	it('says what the account has: name, email, passkeys', async () => {
		const { b } = await signedIn({
			accountMe: async () => ({
				username: 'alice',
				display_name: 'Alice',
				email: null,
				is_admin: true,
				passkeys: [{ id: 'p1', name: 'Laptop', created_at: '2026-01-01' }]
			})
		});
		expect(await b.accountInfo()).toEqual({
			username: 'alice',
			name: 'Alice',
			email: '',
			isAdmin: true,
			passkeys: [{ id: 'p1', name: 'Laptop', created: '2026-01-01' }]
		});
	});

	it('the new-device link carries the pairing secret in its fragment, and the code is cancelled by its token', async () => {
		const { b, f } = await signedIn({
			newDeviceLinkSecret: () => 's3cr3t',
			loginLink: async (minutes) => {
				f.log.push(`loginLink ${minutes}`);
				return { url: 'https://idp/lc/ABCD', token: 'ABCD', expires_at: 1_700_000_900 };
			},
			cancelLoginLink: async (t) => void f.log.push(`cancelLoginLink ${t}`)
		});
		expect(await b.newDeviceLink()).toEqual({ url: 'https://idp/lc/ABCD#harmony-pair=s3cr3t', code: 'ABCD', expiresAt: 1_700_000_900_000 });
		expect(f.log).toContain('loginLink 15');
		await b.cancelNewDeviceLink('ABCD');
		expect(f.log).toContain('cancelLoginLink ABCD');
	});

	it('adding a passkey opens the identity provider without a login link, which would need a passkey', async () => {
		const { b, f } = await signedIn({ loginLink: async () => Promise.reject(new Error('needs a passkey')) });
		// The server redirects there: the browser does not let the app find the provider itself.
		expect(b.managePasskeysLink()).toBe('https://chat.example/.p2/core/v1/auth/passkeys');
	});

	it('asks the server for the link to add a first passkey with', async () => {
		const { b } = await signedIn({ passkeyLink: async () => 'https://idp/lc/ONCE' });
		expect(await b.passkeyLink()).toBe('https://idp/lc/ONCE');
	});

	it('removing a passkey, exporting and deleting are sensitive actions', async () => {
		const proofs: (string | null | undefined)[] = [];
		const gate = (proof?: string | null) => {
			proofs.push(proof);
			if (!proof) throw named('StepUpRequired', { nonce: 'n1' });
		};
		const { b, e } = await signedIn({
			removePasskey: async (_id, proof) => gate(proof),
			exportData: async (proof) => (gate(proof), new Uint8Array([1, 2])),
			deleteAccount: async (proof) => gate(proof)
		});
		await b.removePasskey('p1');
		const file = await b.exportMyData();
		expect(file.name).toBe(`export-${ME}.tar.gz`);
		expect(file.blob.size).toBe(2);
		await b.deleteMyAccount();
		expect(e.popups).toHaveLength(3);
		expect(proofs.filter(Boolean)).toHaveLength(3);
	});

	it('approving the code of another device: preview, step-up approve, deny', async () => {
		const { b, f, e } = await signedIn({
			previewSignIn: async (code) => ({ client_hint: code === 'AAAA-BBBB' ? 'Tablet' : null, expires_in: 300 }),
			approveSignIn: async (code, proof) => {
				if (!proof) throw named('StepUpRequired', { nonce: 'n1' });
				f.log.push(`approveSignIn ${code}`);
			},
			denySignIn: async (code) => void f.log.push(`denySignIn ${code}`)
		});
		expect(await b.previewSignIn('AAAA-BBBB')).toEqual({ device: 'Tablet', expiresIn: 300 });
		expect(await b.previewSignIn('x')).toEqual({ device: 'An unnamed device', expiresIn: 300 });
		await b.approveSignIn('AAAA-BBBB');
		expect(e.popups).toHaveLength(1);
		expect(f.log).toContain('approveSignIn AAAA-BBBB');
		await b.denySignIn('AAAA-BBBB');
		expect(f.log).toContain('denySignIn AAAA-BBBB');
	});

	it('loads and sets the status; presence events and ready carry the statuses of others', async () => {
		const raw = { custom: { emoji: { unicode: '🙂' }, text: 'Out', expires_at: 5 }, activity: { kind: 'playing' as const, text: 'Chess' } };
		const { b, f } = await signedIn({
			status: async () => raw,
			setStatus: async (s) => (f.log.push(`setStatus ${JSON.stringify(s)}`), s)
		});
		const status = { custom: { emoji: { unicode: '🙂' }, text: 'Out', expiresAt: 5 }, activity: raw.activity };
		expect(await b.loadStatus()).toEqual(status);
		expect(await b.setStatus(status)).toEqual(status);
		expect(f.log).toContain(`setStatus ${JSON.stringify(raw)}`);
		const seen: BackendEvent[] = [];
		b.subscribe((e) => seen.push(e));
		f.emit({ type: 'presence', fid: BOB, status: 'online', custom_status: { text: 'Lunch' }, activity: null });
		f.emit({ type: 'statusUpdated', status: raw });
		expect(seen).toContainEqual({ type: 'status', userId: BOB, status: { custom: { emoji: null, text: 'Lunch' }, activity: null } });
		expect(seen).toContainEqual({ type: 'status', userId: ME, status });
		// An invisible account is told of itself as `offline`, with no custom status: its own is kept.
		seen.length = 0;
		f.emit({ type: 'presence', fid: ME, status: 'offline' });
		expect(seen).toEqual([{ type: 'presence', userId: ME, presence: 'offline' }]);
	});

	it('a profile page: the root profile, roles and join date in the community, mutual communities', async () => {
		const { b } = await signedIn({
			getProfile: async (fid) => ({ ...signed(fid), fid, display_name: 'Bob B', avatar: 'av', bot: false, bio: 'Hi there', banner: 'bn', created_at: 99 }),
			getMember: async (c, fid) => {
				if (c === 'g2') throw new Error('not a member');
				return { fid, nick: 'Bobby', roles: ['r1'], joined_at: 7 };
			},
			listCommunities: async () => [
				{ id: 'g1', name: 'Friends', owner: ME, icon: null, banner: null },
				{ id: 'g2', name: 'Others', owner: ME, icon: null, banner: null }
			]
		});
		await b.listChannels('g1'); // the community's roles are known
		const p = await b.profileOf(BOB, { communityId: 'g1' });
		expect(p.user.displayName).toBe('Bobby');
		expect(p).toMatchObject({ root: BOB, server: 'chat.example', bio: 'Hi there', hasBanner: true, hasAvatar: true, joined: 7, created: 99 });
		expect(p.roles.map((r) => r.name)).toEqual(['Mods']);
		expect(p.mutual.map((c) => c.id)).toEqual(['g1']);
		expect(p.note).toBeUndefined();
	});

	it('a profile page names the person by their profile when they have no nick here', async () => {
		const { b } = await signedIn({
			getProfile: async (fid) => ({ ...signed(fid), fid, display_name: 'Bob B', avatar: null, bot: false, bio: null, banner: null, created_at: null }),
			getMember: async (_c, fid) => ({ fid, nick: null, roles: [], joined_at: 7 })
		});
		expect((await b.profileOf(BOB, { communityId: 'g1' })).user.displayName).toBe('Bob B');
	});

	it('a profile page of an invalid profile has nothing from it, and a doubtful one says so', async () => {
		let state: W.ProfileState = 'invalid';
		let outdated = false;
		const { b } = await signedIn({
			getProfile: async (fid) =>
				signed(fid, state === 'invalid' ? { state, problem: 'bad_signature', display_name: null, avatar: null, bio: null, banner: null } : { state, outdated }),
			getMember: async () => {
				throw new Error('not a member');
			}
		});
		const bad = await b.profileOf(BOB, {});
		expect(bad).toMatchObject({ hasAvatar: false, hasBanner: false });
		expect(bad.bio).toBeUndefined();
		expect(bad.note).toBe('This profile is not right, so only the address is shown.');
		// The address, not the name a member list had from the server.
		expect(await b.displayNameOf(BOB)).toBe('bob');
		state = 'verified';
		expect((await b.profileOf(BOB, {})).note).toBeUndefined();
		outdated = true;
		expect((await b.profileOf(BOB, {})).note).toBe('Could not be checked just now. It may be an older version.');
	});

	it('the own profile page carries the values that are on it; a nick is not one of them', async () => {
		const { b } = await signedIn({
			getProfile: async (fid) => signed(fid, { name_from_account: true }),
			getMember: async (_c, fid) => ({ fid, nick: 'Nicky', roles: [], joined_at: 7 })
		});
		expect((await b.profileOf(ME, {})).mine).toEqual({ name: '', bio: 'Hi', avatar: 'a.h', banner: 'b.h' });
		expect((await b.profileOf(ME, { communityId: 'g1' })).mine).toEqual({ bio: 'Hi', avatar: 'a.h', banner: 'b.h' });
		expect((await b.profileOf(BOB, {})).mine).toBeUndefined();
	});

	it('profile changes go the signed way: upload, edit, confirm, shown; events are passed on', async () => {
		const { b, f } = await signedIn({
			uploadPicture: async (data, mime) => (f.log.push(`uploadPicture ${data.length} ${mime}`), { id: 'img.h', data: new Uint8Array([7, 7]) }),
			editProfile: async (edit) => (f.log.push(`editProfile ${JSON.stringify(edit)}`), signed(ME)),
			confirmProfile: async (v) => (f.log.push(`confirmProfile ${JSON.stringify(v)}`), signed(ME)),
			ownProfileShown: async (v) => (f.log.push(`ownProfileShown ${JSON.stringify(v)}`), { profile: signed(ME), not_shown: [] })
		});
		const seen: BackendEvent[] = [];
		b.subscribe((e) => seen.push(e));
		const up = await b.uploadProfilePicture(new File([new Uint8Array([1])], 'a.png', { type: 'image/png' }));
		expect(up).toMatchObject({ id: 'img.h', picture: { size: 2 } });
		expect((await b.saveProfile({ name: 'Ann', bio: '', avatar: 'img.h', banner: '' })).displayName).toBe('Ann');
		await b.confirmProfile({ name: '', bio: 'x' });
		await b.ownProfileShown({ avatar: 'a.h', bio: '' });
		expect(f.log.filter((l) => /^(uploadPicture|editProfile|confirmProfile|ownProfileShown)/.test(l))).toEqual([
			'uploadPicture 1 image/png',
			'editProfile {"display_name":"Ann","bio":null,"avatar":"img.h","banner":null}',
			'confirmProfile {"display_name":"","bio":"x"}',
			'ownProfileShown {"avatar":"a.h","bio":""}'
		]);
		f.emit({ type: 'profileUpdated', profile: signed(ME, { to_confirm: { bio: 'Old' } }) });
		await new Promise((r) => setTimeout(r, 0));
		expect(seen).toContainEqual({ type: 'profile.updated', profile: expect.objectContaining({ toConfirm: { bio: 'Old' } }) });
	});

	it('display names come from the profile, asked once per person; a failure is silent and asked again later', async () => {
		let asked = 0;
		let fail = true;
		const { b } = await signedIn({
			getProfile: async (fid) => {
				asked++;
				if (fid === 'eve@far.example' && fail) throw new Error('down');
				return { ...signed(fid), fid, display_name: fid === BOB ? ' Bob B ' : null, avatar: null, bot: false, bio: null, banner: null, created_at: null };
			}
		});
		const [a, c] = await Promise.all([b.displayNameOf(BOB), b.displayNameOf(BOB)]);
		expect([a, c]).toEqual(['Bob B', 'Bob B']);
		expect(await b.displayNameOf(BOB)).toBe('Bob B');
		expect(asked).toBe(1);
		expect(await b.displayNameOf(ME)).toBeNull();
		expect(await b.displayNameOf('eve@far.example')).toBeNull();
		fail = false;
		expect(await b.displayNameOf('eve@far.example')).toBeNull();
		expect(asked).toBe(4);
	});

	it('a picture reuses the profile asked for the name', async () => {
		const { b, f } = await signedIn();
		await b.displayNameOf(BOB);
		const before = f.log.length;
		expect((await b.loadPicture({ user: BOB }))?.size).toBe(1);
		expect(f.log.slice(before)).toEqual([`downloadActorImage ${BOB} img-bob`]);
	});

	it('a profile page of someone whose server cannot be asked says so', async () => {
		const { b } = await signedIn({
			getProfile: async () => {
				throw new Error('down');
			},
			getMember: async () => {
				throw new Error('no');
			}
		});
		const p = await b.profileOf('eve@far.example', {});
		expect(p.note).toContain('far.example could not be asked for the full profile');
	});

	it('the sign-in code of another device: the device flow signs in once approved', async () => {
		const f = fake();
		const e = env();
		let polls = 0;
		f.mod.DeviceSignIn = {
			start: async (server, hint) => {
				f.log.push(`DeviceSignIn.start ${server} ${hint}`);
				return {
					userCode: 'ABCD-EFGH',
					verificationUri: 'https://chat.example/device',
					verificationUriComplete: 'https://chat.example/device?c=ABCD-EFGH',
					expiresIn: 600,
					interval: 0.001,
					poll: async () => (++polls < 3 ? undefined : { enroll: async () => session })
				};
			}
		};
		const b = new WasmBackend(f.mod, e.env);
		expect(await b.startDeviceSignIn()).toEqual({ code: 'ABCD-EFGH', url: 'https://chat.example/device?c=ABCD-EFGH', expiresIn: 600 });
		await b.finishDeviceSignIn();
		expect(polls).toBe(3);
		expect(f.saved.get('default')).toBeDefined();
		expect(f.log).toContain(`ChatClient.start sess-1`);
		expect(f.log).toContain('DeviceSignIn.start https://chat.example Web browser');
	});

	it('cancelling the device flow stops it; opening a code link keeps its pairing secret', async () => {
		const f = fake();
		const e = env();
		f.mod.DeviceSignIn = {
			start: async () => ({ userCode: 'X', verificationUri: '', verificationUriComplete: '', expiresIn: 600, interval: 0.001, poll: async () => undefined })
		};
		f.mod.oneTimeLink = (server, input) => `${server}/code/${input.split('#')[0].split('/').pop()}`;
		const opened: string[] = [];
		const b = new WasmBackend(f.mod, { ...e.env, open: (u: string) => void opened.push(u) } as BrowserEnv);
		await b.startDeviceSignIn();
		const done = b.finishDeviceSignIn();
		b.cancelDeviceSignIn();
		await expect(done).rejects.toThrow('The sign-in was cancelled.');
		// Opened within the click, or the browser blocks the tab.
		const open = b.openSignInCode('https://idp/lc/ABCD#harmony-pair=s3cr3t');
		expect(opened).toEqual(['https://chat.example/code/ABCD']);
		await open;
		expect(e.storage.getItem('harmony.pair')).toBe('s3cr3t');
	});

	it('the device flow tells a refused sign-in from an expired code, as the desktop does', async () => {
		for (const [name, text] of [
			['SignInRefused', 'The sign-in was refused.'],
			['SignInExpired', 'The code expired. Try again for a new one.']
		]) {
			const f = fake();
			f.mod.DeviceSignIn = {
				start: async () => ({
					userCode: 'X',
					verificationUri: '',
					verificationUriComplete: '',
					expiresIn: 600,
					interval: 0.001,
					poll: async () => Promise.reject(named(name))
				})
			};
			const b = new WasmBackend(f.mod, env().env);
			await b.startDeviceSignIn();
			await expect(b.finishDeviceSignIn()).rejects.toMatchObject({ message: text, name });
		}
	});
});

describe('WasmBackend: DMs, privacy, receipts and the rail', () => {
	async function signedIn() {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		return { f, b, chat: f.chatRef() as unknown as Record<string, (...a: unknown[]) => Promise<unknown>> };
	}

	it('a DM with someone new is a draft until the first message starts it', async () => {
		const { b, chat } = await signedIn();
		const dm = { id: 'd1', type: 'dm', recipients: [ME, BOB], created_at: 1 };
		chat.findDm = async () => null;
		chat.startDm = async (peer, first) => ({ ...dm, id: `real-${String(peer)}-${String(first)}` });
		const draft = await b.openDirectConversation([BOB]);
		expect(draft).toMatchObject({ draft: true, id: `draft:${BOB}`, memberIds: [ME, BOB] });
		const started = await b.sendFirstMessage(BOB, 'hi');
		expect(started.id).toBe(`real-${BOB}-hi`);
		chat.findDm = async () => dm;
		expect(await b.openDirectConversation([BOB])).toMatchObject({ id: 'd1' });
		expect((await b.openDirectConversation([BOB])).draft).toBeUndefined();
	});

	it('a DM started as a persona carries it in the request; one that existed gets it set', async () => {
		const { b, chat } = await signedIn();
		const dm = { id: 'd1', type: 'dm', recipients: [ME, BOB], created_at: 1 };
		const calls: string[] = [];
		chat.startDm = async () => (calls.push('startDm'), dm);
		chat.startDmAs = async (peer, first, pid) => (calls.push(`startDmAs ${String(peer)} ${String(first)} ${String(pid)}`), { ...dm, personas: { [ME]: 'cert' } });
		chat.verifyPersona = async () => ({ pid: 'work', display_name: 'Work' });
		chat.setDmPersona = async (id, pid) => void calls.push(`setDmPersona ${String(id)} ${String(pid)}`);
		const made = await b.sendFirstMessage(BOB, 'hi', 'work');
		expect(calls).toEqual([`startDmAs ${BOB} hi work`]);
		expect(made).toMatchObject({ id: 'd1', myPersona: 'work' });
		// Without a persona the plain call is used.
		calls.length = 0;
		await b.sendFirstMessage(BOB, 'hi');
		expect(calls).toEqual(['startDm']);
		// A DM that existed comes back without the persona: it is presented there.
		calls.length = 0;
		chat.startDmAs = async () => (calls.push('startDmAs'), dm);
		expect(await b.sendFirstMessage(BOB, 'hi', 'work')).toMatchObject({ myPersona: 'work' });
		expect(calls).toEqual(['startDmAs', 'setDmPersona d1 work']);
	});

	it('an accepted request and the DM events carry the personas, not only the list', async () => {
		const { b, chat, f } = await signedIn();
		const dm = { id: 'd1', type: 'dm', recipients: [ME, BOB], created_at: 1, personas: { [BOB]: 'cert' } };
		chat.acceptDmRequest = async () => dm;
		chat.verifyPersona = async () => ({ pid: 'owl', display_name: 'Owl' });
		const marks = { [BOB]: { pid: 'owl', displayName: 'Owl' } };
		expect((await b.acceptDmRequest('d1')).personas).toEqual(marks);
		const seen: unknown[] = [];
		b.subscribe((e) => seen.push(e));
		f.emit({ type: 'dmCreated', channel: dm });
		f.emit({ type: 'dmUpdated', channel: dm });
		await vi.waitFor(() => expect(seen).toContainEqual({ type: 'conversation.personas', conversationId: 'd1', personas: marks, memberIds: [ME, BOB] }));
		expect(seen).toContainEqual(expect.objectContaining({ type: 'conversation.created', conversation: expect.objectContaining({ personas: marks }) }));
	});

	it('the privacy settings and personal invites are mapped, the link is on the server', async () => {
		const { b, chat } = await signedIn();
		chat.dmSettings = async () => ({ dm_from: 'community', communities: { g1: false } });
		expect(await b.dmPrivacy()).toEqual({ dmFrom: 'community', communities: { g1: false } });
		chat.listDmInvites = async () => [{ code: 'abc', uses: 2, max_uses: null }];
		expect(await b.listDmInvites()).toEqual([{ code: 'abc', link: `${ORIGIN}/invite/abc`, expiresAt: null, uses: 2, maxUses: null }]);
	});

	it('a read position names who read up to which message', async () => {
		const { b, chat } = await signedIn();
		chat.readPositions = async () => [{ fid: BOB, last_read_id: 'm5', read_at: 9 }];
		expect(await b.loadReadReceipts('c1')).toEqual([{ user: BOB, upTo: 'm5', at: 9 }]);
	});

	it('saving the rail puts the changed spaces and deletes the folders that are gone, keeping the pins', async () => {
		const { b, chat } = await signedIn();
		const puts: string[] = [];
		const deleted: string[] = [];
		chat.listSpaces = async () => [
			{ key: 'chat.example/g1', host: 'chat.example', kind: 'community', id: 'g1', position: 0, pinned: ['x'] },
			{ key: 'folder/old', host: '', kind: 'folder', id: 'old', position: 1 }
		];
		chat.putSpace = async (s) => void puts.push(JSON.stringify([(s as W.Space).key, (s as W.Space).pinned ?? []]));
		chat.deleteSpace = async (k) => void deleted.push(String(k));
		await b.saveRail([{ community: 'g1' }]);
		// The community is unchanged (same place, pins kept): nothing to put.
		expect(puts).toEqual([]);
		expect(deleted).toEqual(['folder/old']);
		await b.saveRail([{ folder: { id: 'f', name: null, color: null, communities: ['g1'] } }]);
		expect(puts).toEqual([JSON.stringify(['folder/f', []]), JSON.stringify(['chat.example/g1', ['x']])]);
	});
});

describe('WasmBackend: downloads, reconnecting and the certificate', () => {
	async function signedIn() {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		const events: BackendEvent[] = [];
		b.subscribe((e) => events.push(e));
		return { f, b, events };
	}

	it('asks the server of the channel for an attachment, also from a thread', async () => {
		const { f, b } = await signedIn();
		const a = { id: 'a1', name: 'a.txt', size: 3, mime: 'text/plain', ref: { id: 'a1' } };
		f.emit({ type: 'threadChanged', thread: thread('t1', 'c1') });
		await b.downloadAttachment('t1', a);
		expect(f.log).toContain('downloadAttachment c1 a1');
	});

	it('passes on whether a connection was resumed', async () => {
		const { f, events } = await signedIn();
		f.emit({ type: 'connected', host: 'a.example', home: true, resumed: true });
		f.emit({ type: 'connected', host: 'a.example', home: true, resumed: false });
		expect(events).toEqual([
			{ type: 'connection', connected: true, resumed: true, host: 'a.example', home: true },
			{ type: 'connection', connected: true, resumed: false, host: 'a.example', home: true }
		]);
	});

	it('saves a renewed certificate at once and says when the session ended', async () => {
		const { f, events } = await signedIn();
		f.emit({ type: 'certRenewed', cert_pem: 'PEM' });
		f.emit({ type: 'sessionEnded', reason: 'Sign in again.' });
		await Promise.resolve();
		expect(f.log).toContain('saveCertificate default PEM');
		expect(events).toContainEqual({ type: 'session.ended', message: 'Sign in again.' });
	});
});

describe('WasmBackend: another server', () => {
	it('says which server a connection is about, and which ones do not answer', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		const events: unknown[] = [];
		b.subscribe((e) => events.push(e));
		f.emit({ type: 'disconnected', host: 'b.example', home: false, reason: 'gone' });
		f.emit({ type: 'hostUnavailable', host: 'b.example', communityIds: ['g0'] });
		f.emit({ type: 'hostAvailable', host: 'b.example' });
		expect(events.slice(-3)).toEqual([
			{ type: 'connection', connected: false, host: 'b.example', home: false },
			{ type: 'host.unavailable', host: 'b.example', communityIds: ['g0'] },
			{ type: 'host.available', host: 'b.example' }
		]);
	});

	it('saves the arrangement with the server of a community that cannot be read now', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		const chat = f.chatRef() as unknown as Record<string, unknown>;
		const puts: W.Space[] = [];
		chat.listSpaces = async () => [{ key: 'b.example/g0', host: 'b.example', kind: 'community', id: 'g0', position: 4 }];
		chat.putSpace = async (s: W.Space) => void puts.push(s);
		await b.saveRail([{ community: 'g0' }]);
		expect(puts.map((s) => s.key)).toEqual(['b.example/g0']);
	});
});

describe('WasmBackend: a held chat', () => {
	it('says who keeps a chat from sending', async () => {
		const f = fake({ saved: true });
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		expect(await b.held('ch1')).toEqual({ userId: BOB, mine: false, reason: 'unapproved' });
		expect(await b.held('other')).toBeNull();
	});
});

describe('WasmBackend: one tab runs the client', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	/** Two tabs of one browser with one saved session: the first runs, the second waits. */
	async function two() {
		const browser = fakeBrowser();
		const f = fake({ saved: true });
		const [a, c] = [env(browser.tab()), env(browser.tab())];
		const [owner, waiting] = [new WasmBackend(f.mod, a.env), new WasmBackend(f.mod, c.env)];
		await owner.getAuthStatus();
		const shown: boolean[] = [];
		waiting.watchTab((v) => shown.push(v));
		const status: { is?: boolean } = {};
		void waiting.getAuthStatus().then((s) => (status.is = s.authenticated));
		await vi.advanceTimersByTimeAsync(1000);
		const starts = () => f.log.filter((l) => l.startsWith('ChatClient.start')).length;
		return { f, a, browser, owner, waiting, shown, status, starts };
	}

	it('the second tab opens and starts nothing', async () => {
		const { f, shown, status, starts } = await two();
		expect(shown).toEqual([true]);
		expect(status.is).toBeUndefined();
		expect(starts()).toBe(1);
		expect(f.log.filter((l) => l === 'sweep')).toHaveLength(1);
	});

	it('"Use it here" closes the owner, reloads it and starts here', async () => {
		const { f, a, waiting, status, starts, shown } = await two();
		waiting.useHere();
		await vi.advanceTimersByTimeAsync(0);
		expect(f.log).toContain('close');
		expect(a.visited).toContain('reload');
		expect(status.is).toBe(true);
		expect(starts()).toBe(2);
		expect(shown).toEqual([true, false]);
	});

	it('a sign-out in the owner brings the waiting tab to the sign-in page', async () => {
		const { owner, status, starts } = await two();
		await owner.logout();
		await vi.advanceTimersByTimeAsync(3000);
		expect(status.is).toBe(false);
		expect(starts()).toBe(1);
	});

	it('a sign-in takes over without asking', async () => {
		const { f, a, owner, browser } = await two();
		owner.onUnsent(() => ({ messages: 1, drafts: 0, uploads: 0 }));
		// A third tab, back from the identity provider, while the second waits.
		const d = env(browser.tab());
		const signingIn = new WasmBackend(f.mod, d.env);
		d.storage.setItem('harmony.login', 'saved');
		let done = false;
		void signingIn.completeLogin(`${ORIGIN}/auth/callback?code=c&state=s`).then(() => (done = true));
		await vi.advanceTimersByTimeAsync(6000);
		expect(a.visited).toContain('reload');
		expect(done).toBe(true);
	});

	it('a client that cannot be closed still gives the lock up', async () => {
		const { f, a, waiting, status } = await two();
		(f.chatRef() as { close: () => Promise<void> }).close = () => {
			throw new Error('the module has crashed');
		};
		waiting.useHere();
		await vi.advanceTimersByTimeAsync(0);
		expect(a.visited).toContain('reload');
		expect(status.is).toBe(true);
	});

	it('a sign-out whose close throws gives the lock up', async () => {
		const { f, owner, status } = await two();
		(f.chatRef() as { close: () => Promise<void> }).close = () => {
			throw new Error('the module has crashed');
		};
		await owner.logout().catch(() => {});
		await vi.advanceTimersByTimeAsync(3000);
		expect(status.is).toBe(false);
	});

	it('a hand-over while the client starts waits for the start and closes it', async () => {
		const browser = fakeBrowser();
		const f = fake({ saved: true });
		const start = f.mod.ChatClient.start;
		let go!: () => void;
		f.mod.ChatClient.start = async (...args) => {
			await new Promise<void>((r) => (go = r));
			return start(...args);
		};
		const [a, c] = [env(browser.tab()), env(browser.tab())];
		const [owner, waiting] = [new WasmBackend(f.mod, a.env), new WasmBackend(f.mod, c.env)];
		void owner.getAuthStatus().catch(() => {});
		await vi.advanceTimersByTimeAsync(0);
		const first = go;
		void waiting.getAuthStatus().catch(() => {});
		await vi.advanceTimersByTimeAsync(1000);
		waiting.useHere();
		await vi.advanceTimersByTimeAsync(2000);
		expect(a.visited).toEqual([]);
		first();
		await vi.advanceTimersByTimeAsync(0);
		expect(f.log).toContain('close');
		expect(a.visited).toContain('reload');
	});

	it('"Use it here" during a sign-out waits for it', async () => {
		const { f, a, owner, waiting, status } = await two();
		let done!: () => void;
		(f.chatRef() as { signOut: () => Promise<string> }).signOut = () => new Promise((r) => (done = () => r('revoked')));
		const out = owner.logout();
		await vi.advanceTimersByTimeAsync(0);
		waiting.useHere();
		await vi.advanceTimersByTimeAsync(6000);
		expect(a.visited).toEqual([]);
		done();
		await out;
		await vi.advanceTimersByTimeAsync(3000);
		expect(a.visited).toContain('reload');
		expect(status.is).toBe(false);
	});

	it('unsent things in the owner are told first; a cancel changes nothing', async () => {
		const { a, owner, waiting, status } = await two();
		const unsent = { messages: 2, drafts: 0, uploads: 1 };
		owner.onUnsent(() => unsent);
		const takes: unknown[] = [];
		waiting.watchTake((s) => takes.push(s));
		waiting.useHere();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(takes.at(-1)).toEqual(unsent);
		waiting.cancelUse();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(a.visited).toEqual([]);
		expect(status.is).toBeUndefined();
		waiting.useHere();
		await vi.advanceTimersByTimeAsync(0);
		waiting.useHere(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(a.visited).toContain('reload');
		expect(status.is).toBe(true);
	});

	it('a refused store closes the client, says so, and "Use it here" reloads', async () => {
		const f = fake({ saved: true });
		const a = env();
		const b = new WasmBackend(f.mod, a.env);
		const shown: boolean[] = [];
		b.watchTab((v) => shown.push(v));
		await b.getAuthStatus();
		f.emit({ type: 'storeTaken' });
		await vi.advanceTimersByTimeAsync(0);
		expect(f.log).toContain('close');
		expect(shown).toEqual([true]);
		b.useHere();
		expect(a.visited).toEqual(['reload']);
	});
});

/** A tab of `browser` that comes back from the identity provider. Its client is not started. */
function signingIn(browser: ReturnType<typeof fakeBrowser>, enroll: () => Promise<unknown>) {
	const mod = { Login: { restore: () => ({ finish: async () => ({ enroll }) }) } };
	const data = new Map([['harmony.login', 'saved']]);
	const storage = {
		getItem: (k: string) => data.get(k) ?? (k === 'harmony.login' ? 'saved' : null),
		setItem: (k: string, v: string) => void data.set(k, v),
		removeItem: (k: string) => void data.delete(k)
	};
	const port = browser.tab();
	const visited: string[] = [];
	const env = { tabs: port, storage, origin: 'https://a.test', reload: () => visited.push('reload'), navigate: (url: string) => visited.push(url) };
	const backend = new WasmBackend(mod as never, env as never);
	const saved: unknown[] = [];
	const inner = backend as unknown as { keyStore(): unknown; start(): Promise<void>; owner: { acquire(): Promise<void> } };
	inner.keyStore = async () => ({ save: async (_: string, s: unknown) => void saved.push(s), sweep: async () => {} });
	inner.start = async () => {};
	return { backend, port, data, visited, saved, owner: inner.owner, done: () => backend.completeLogin('https://a.test/auth/callback?code=c') };
}

/** Whether a tab opened now gets the client. */
async function starts(browser: ReturnType<typeof fakeBrowser>) {
	const third = signingIn(browser, async () => ({}));
	let started = false;
	void third.owner.acquire().then(() => (started = true));
	await vi.waitFor(() => expect(started).toBe(true), { timeout: 4500 });
}

describe('a sign-in and the tab lock', () => {
	it('of two sign-ins at once only one becomes a device, and the other leaves the queue', async () => {
		const browser = fakeBrowser();
		const enroll = vi.fn(async () => ({}));
		const tabs = [signingIn(browser, enroll), signingIn(browser, enroll)];
		const ends = await Promise.all(tabs.map((t) => t.done().then(() => 'here', (e: Error) => e.message)));
		expect(ends).toContain('here');
		// Told while the other was still signing in, or once it had.
		expect(ends.find((e) => e !== 'here')).toMatch(/^(You signed in in another tab|Another tab is signing in)\./);
		expect(enroll).toHaveBeenCalledTimes(1);
		tabs[ends.indexOf('here')].port.gone();
		await starts(browser);
	}, 10_000);

	it('a sign-in that fails gives the lock up', async () => {
		const browser = fakeBrowser();
		const tab = signingIn(browser, async () => Promise.reject(new Error('no')));
		await expect(tab.done()).rejects.toThrow('no');
		await starts(browser);
	}, 10_000);

	it('a sign-in that comes while another one registers its device gives way', async () => {
		const browser = fakeBrowser();
		let finish!: () => void;
		const first = signingIn(browser, () => new Promise((r) => (finish = () => r({}))));
		const one = first.done();
		await vi.waitFor(() => expect(finish).toBeDefined());
		const enroll = vi.fn(async () => ({}));
		await expect(signingIn(browser, enroll).done()).rejects.toThrow('Another tab is signing in. Close it or try again.');
		finish();
		await one;
		expect(enroll).not.toHaveBeenCalled();
	});

	it('a tab that wakes up after another one took over saves nothing', async () => {
		const browser = fakeBrowser();
		let finish!: () => void;
		const end = vi.fn(async () => {});
		const first = signingIn(browser, () => new Promise((r) => (finish = () => r({ end }))));
		const one = first.done();
		await vi.waitFor(() => expect(finish).toBeDefined());
		first.port.freeze();
		// Takes the lock by force once the frozen tab has not answered.
		await signingIn(browser, async () => ({})).done();
		// The server's answer is handled before the tab hears that the lock is gone.
		finish();
		await expect(one).rejects.toThrow('You signed in in another tab.');
		expect(first.saved).toEqual([]);
		// The device it registered does not stay on the account.
		expect(end).toHaveBeenCalledTimes(1);
	}, 10_000);

	it('a tab taken over while it signs in says so where it lands', async () => {
		const browser = fakeBrowser();
		const first = signingIn(browser, () => new Promise(() => {}));
		void first.done().catch(() => {});
		await new Promise((r) => setTimeout(r, 50));
		const other = signingIn(browser, async () => ({}));
		void (other.owner as unknown as { take(how: object): Promise<void> }).take({ anyway: true });
		await vi.waitFor(() => expect(first.visited).toEqual(['https://a.test/login']), { timeout: 7000 });
		expect(first.backend.takeNote()).toContain('before this one had finished signing in');
	}, 10_000);
});

describe('WasmBackend: writing to somebody and invites that cannot be read', () => {
	async function signedIn(extra: Partial<W.WasmChat> = {}, e = env()) {
		const f = fake({ saved: true });
		const start = f.mod.ChatClient.start;
		f.mod.ChatClient.start = async (...args) => Object.assign(await start(...args), extra);
		const b = new WasmBackend(f.mod, e.env);
		await b.getAuthStatus();
		return b;
	}
	const answers = (status: number) => () => Promise.reject(Object.assign(new Error('no'), { status }));
	const dm = (id: string, extra: Partial<W.Channel> = {}): W.Channel => ({ id, type: 'dm', recipients: [ME, BOB], created_at: 5, ...extra });

	it('says "no account" only when the server does', async () => {
		const empty = await signedIn({ getProfile: async (fid) => ({ ...signed(fid), fid, display_name: null, avatar: null, bot: false, bio: null, banner: null, created_at: null }) });
		expect(await empty.lookupAccount(BOB)).toBe('found');
		expect(await (await signedIn({ getProfile: answers(404) })).lookupAccount(BOB)).toBe('missing');
		expect(await (await signedIn({ getProfile: answers(502) })).lookupAccount(BOB)).toBe('unreachable');
	});

	it('starts a group in one call, with the persona, and reports who was not asked', async () => {
		const calls: unknown[] = [];
		const b = await signedIn({
			createGroup: async (...args) => (calls.push(args), { channel: dm('g9', { type: 'group_dm', recipients: [ME, BOB, 'eve@b.example'] }), not_asked: ['eve@b.example'] })
		});
		const made = await b.openDirectConversationAs([BOB, 'eve@b.example'], 'work', 'Lunch');
		expect(calls).toEqual([[[BOB, 'eve@b.example'], 'Lunch', 'work']]);
		expect(made).toMatchObject({ id: 'g9', myPersona: 'work', notAsked: ['eve@b.example'] });
	});

	it('gives back a conversation that is still their request, as it is', async () => {
		const set = vi.fn(async () => {});
		const listDmRequests = async () => [{ id: 'r1', from: BOB, host: 'b.example', channel_id: 'd7', channel_type: 'dm', created_at: 1, ignored: false }] as never;
		const b = await signedIn({ findDm: async () => dm('d7', { request: true }), setDmPersona: set, listDmRequests });
		expect(await b.openDirectConversationAs([BOB], 'work')).toMatchObject({ id: 'd7', request: true });
		expect(set).not.toHaveBeenCalled();
	});

	it('their request that is no longer listed opens as a draft: writing accepts it, opening does not', async () => {
		const calls: string[] = [];
		const b = await signedIn({
			findDm: async () => dm('d7', { request: true }),
			listDmRequests: async () => [],
			startDm: async () => (calls.push('startDm'), dm('d7'))
		});
		const opened = await b.openDirectConversationAs([BOB], null);
		expect(opened).toMatchObject({ draft: true, id: `draft:${BOB}` });
		expect(opened.request).toBeUndefined();
		expect(calls).toEqual([]);
		await b.sendFirstMessage(BOB, 'sorry');
		expect(calls).toEqual(['startDm']);
	});

	it('asks somebody of a group again', async () => {
		const calls: unknown[] = [];
		const b = await signedIn({ addDmRecipient: async (...args) => (calls.push(args), dm('g9')) });
		await b.askAgain('g9', BOB);
		expect(calls).toEqual([['g9', BOB]]);
	});

	it('calls an invite of another server invalid only when that server does', async () => {
		for (const status of [404, 410]) expect(await (await signedIn({ previewInviteOn: answers(status) })).getInvite('k', 'a.example')).toBeNull();
		for (const status of [429, 500]) await expect((await signedIn({ previewInviteOn: answers(status) })).getInvite('k', 'a.example')).rejects.toThrow();
		await expect((await signedIn({ previewInviteOn: () => Promise.reject(new Error('cannot reach')) })).getInvite('k', 'a.example')).rejects.toThrow();
	});

	it('does the same for an invite of this server', async () => {
		const at = async (status: number) => {
			const e = env();
			e.env.fetch = async () => new Response('{}', { status });
			return new WasmBackend(fake().mod, e.env).getInvite('k');
		};
		expect(await at(410)).toBeNull();
		await expect(at(500)).rejects.toThrow();
	});

	it('gives the picture of the community, fetched without a session from the invite server', async () => {
		const asked: string[] = [];
		const e = env();
		e.env.fetch = async (url) => {
			asked.push(String(url));
			return String(url).includes('/images/')
				? new Response('pix')
				: new Response(JSON.stringify({ kind: 'community', community: { name: 'Friends', icon: 'img1', member_count: 2 } }));
		};
		const b = new WasmBackend(fake().mod, e.env);
		expect((await b.getInvite('k'))?.icon).toBe('img1');
		expect(await (await b.loadPicture({ inviteIcon: 'img1' }))?.text()).toBe('pix');
		await b.loadPicture({ inviteIcon: 'img2', host: 'far.example' });
		expect(asked.slice(1)).toEqual([
			`${ORIGIN}/.p2/harmony-chat/v0/images/img1`,
			'https://far.example/.p2/harmony-chat/v0/images/img2'
		]);
	});

	it('keeps the way back until the sign-in worked', async () => {
		const e = env();
		e.storage.setItem('harmony.login', 'saved-login');
		e.storage.setItem('harmony.returnTo', '/invite/k');
		const f = fake();
		f.mod.Login.restore = () => ({ finish: () => Promise.reject(new Error('cancelled')) }) as never;
		const b = new WasmBackend(f.mod, e.env);
		await expect(b.completeLogin(`${ORIGIN}/auth/callback?error=access_denied`)).rejects.toThrow('cancelled');
		expect(b.pendingReturn()).toBe('/invite/k');
	});
});

describe('emoji of other communities', () => {
	const pic = { id: 'att1', size: 5, animated: false, digest: 'd1', key: 'k' };
	async function signedIn(extra: Partial<W.WasmChat> = {}) {
		const f = fake({ saved: true });
		Object.assign(f.chatRef(), extra);
		const b = new WasmBackend(f.mod, env().env);
		await b.getAuthStatus();
		return { f, b };
	}

	it('lists what can be used in a conversation', async () => {
		const { b } = await signedIn({
			usableEmoji: async () => [
				{ community_id: 'g2', community_name: 'Far', host: 'h', community_icon: null, own: false, sendable: false, emoji: [{ id: 'e1', community_id: 'g2', name: 'party', animated: true, mime: 'image/gif', size: 1, created_by: ME, created_at: 1 }] }
			]
		});
		expect(await b.usableEmoji('c1')).toEqual([{ communityId: 'g2', name: 'Far', own: false, sendable: false, emoji: [{ id: 'e1', name: 'party', animated: true }] }]);
	});

	it('draws an emoji from its pictures, in the channel it is in', async () => {
		const asked: unknown[] = [];
		const { b } = await signedIn({ emojiImage: async (...a) => (asked.push(a), a[1] === 'e1' ? { bytes: new Uint8Array([1, 2]), mime: 'image/gif' } : null) });
		const blob = await b.loadPicture({ conversation: 'c1', emoji: 'e1', pictures: [pic] });
		expect(blob).toMatchObject({ size: 2, type: 'image/gif' });
		expect(asked[0]).toEqual(['c1', 'e1', [pic]]);
		expect(await b.loadPicture({ conversation: 'c1', emoji: 'e2' })).toBeNull();
	});

	it('joins and leaves a reaction by its tag, and passes on what was sent as text', async () => {
		const log: string[] = [];
		const { b } = await signedIn({
			joinReaction: async (c, m, t) => void log.push(`join ${c} ${m} ${t}`),
			leaveReaction: async (c, m, t) => void log.push(`leave ${c} ${m} ${t}`),
			addReaction: async () => ['e1'],
			editMessage: async () => ['e2']
		});
		await b.setReaction('c1', 'm1', '👍', true, 'tg');
		await b.setReaction('c1', 'm1', '👍', false, 'tg');
		expect(log).toEqual(['join c1 m1 tg', 'leave c1 m1 tg']);
		expect(await b.setReaction('c1', 'm1', '<:p:e1>', true)).toEqual(['e1']);
		expect(await b.editMessage('c1', 'm1', 'new')).toEqual(['e2']);
	});

	it('maps the pictures of a message and its reactions, and of an added reaction', async () => {
		const { b, f } = await signedIn();
		const chat = f.chatRef();
		const m = textMessage('m1', 'c1', '<:p:e1>', { dropped_pictures: ['e9'], reactions: [{ tag: 'tg', emoji: '<:p:e1>', pictures: [pic], count: 1, me: false }] });
		m.body!.expressions = [{ kind: 'emoji', id: 'e1', name: 'p', picture: pic }];
		chat.listMessages = async () => ({ items: [m], has_more_before: false, has_more_after: false });
		const [got] = (await b.getMessages('c1', { limit: 1 })).messages;
		expect(got.emojiPictures).toEqual({ e1: pic });
		expect(got.droppedPictures).toEqual(['e9']);
		expect(got.reactions[0]).toMatchObject({ tag: 'tg', pictures: [pic] });
		const seen: BackendEvent[] = [];
		b.subscribe((e) => seen.push(e));
		f.emit({ type: 'reactionAdded', channel_id: 'c1', message_id: 'm1', tag: 'tg', emoji: '<:p:e1>', pictures: [pic], fid: BOB, count: 2 });
		expect(seen[0]).toMatchObject({ type: 'reaction.changed', pictures: [pic] });
	});
});
