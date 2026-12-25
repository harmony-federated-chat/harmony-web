// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { MismatchCounter, SpeakingMeter, callEventOf, callRecordText, reduceIncoming, parseChosenDevices, arrangeTiles, callPhase, layerFor, layerChoices, phaseText, roomMembers, voiceItems, voiceItemLabel, type VoiceSubject } from './voice';
import type { CallInfo, RoomState } from '../voice/types';

const st = (fid: string, over: Partial<RoomState> = {}): RoomState => ({
	channel_id: 'c1',
	connection_id: 'conn-' + fid,
	fid,
	self_mute: false,
	self_deaf: false,
	server_mute: false,
	server_deaf: false,
	camera: false,
	screen: false,
	screen_audio: false,
	joined_at: 1,
	...over
});
const name = (fid: string) => fid.split('@')[0];

describe('roomMembers', () => {
	it('orders by join time, then address, and names them', () => {
		const m = roomMembers([st('b@x', { joined_at: 5 }), st('z@x', { joined_at: 2 }), st('a@x', { joined_at: 5 })], [], name);
		expect(m.map((x) => x.name)).toEqual(['z', 'a', 'b']);
	});
	it('shows the speaking ring only for people who are not muted', () => {
		const m = roomMembers([st('a@x'), st('b@x', { self_mute: true }), st('c@x', { server_mute: true })], ['conn-a@x', 'conn-b@x', 'conn-c@x'], name);
		expect(m.map((x) => x.speaking)).toEqual([true, false, false]);
	});
	it('says muted for a self or a server mute, deafened for self or server deaf', () => {
		const [a, b, c] = roomMembers([st('a@x', { self_mute: true }), st('b@x', { server_deaf: true }), st('c@x')], [], name);
		expect([a.muted, a.deafened]).toEqual([true, false]);
		expect([b.muted, b.deafened]).toEqual([false, true]);
		expect([c.muted, c.deafened]).toEqual([false, false]);
		expect(a.serverMuted).toBe(false);
	});
	it('marks the server mute apart from the self mute', () => {
		const [a] = roomMembers([st('a@x', { server_mute: true })], [], name);
		expect(a.serverMuted).toBe(true);
	});
	it('carries the camera and screen flags and lists one person once per connection', () => {
		const m = roomMembers([st('a@x', { camera: true, screen: true })], [], name);
		expect(m[0]).toMatchObject({ camera: true, screen: true, fid: 'a@x' });
	});
});

describe('callPhase', () => {
	it('is connecting until the transport is up and the keys arrived', () => {
		expect(callPhase({ state: 'new', keysReady: false })).toBe('connecting');
		expect(callPhase({ state: 'connecting', keysReady: false })).toBe('connecting');
		expect(callPhase({ state: 'connected', keysReady: false })).toBe('connecting');
		expect(callPhase({ state: 'connected', keysReady: true })).toBe('connected');
	});
	it('is reconnecting when the link dropped, failed when it gave up', () => {
		expect(callPhase({ state: 'disconnected', keysReady: true })).toBe('reconnecting');
		expect(callPhase({ state: 'failed', keysReady: true })).toBe('failed');
		expect(callPhase({ state: 'closed', keysReady: true })).toBe('failed');
	});
	it('has a short text for each phase', () => {
		expect(phaseText('connecting')).toBe('Connecting...');
		expect(phaseText('connected')).toBe('Voice connected');
		expect(phaseText('reconnecting')).toBe('Reconnecting...');
		expect(phaseText('failed')).toBe('Connection lost');
	});
});

describe('layerFor', () => {
	it('pauses what is not visible', () => {
		expect(layerFor({ kind: 'camera', width: 400, visible: false, focused: false })).toBe('off');
		expect(layerFor({ kind: 'screen', width: 1200, visible: false, focused: true })).toBe('off');
	});
	it('picks the layer by the rendered size: thumbnail q, tile h, focused f', () => {
		expect(layerFor({ kind: 'camera', width: 160, visible: true, focused: false })).toBe('q');
		expect(layerFor({ kind: 'camera', width: 240, visible: true, focused: false })).toBe('q');
		expect(layerFor({ kind: 'camera', width: 420, visible: true, focused: false })).toBe('h');
		expect(layerFor({ kind: 'camera', width: 900, visible: true, focused: true })).toBe('f');
		expect(layerFor({ kind: 'camera', width: 700, visible: true, focused: false })).toBe('f');
	});
	it('never asks a screen share for q (it has h and f only)', () => {
		expect(layerFor({ kind: 'screen', width: 100, visible: true, focused: false })).toBe('h');
		expect(layerFor({ kind: 'screen', width: 900, visible: true, focused: true })).toBe('f');
	});
});

describe('layerChoices', () => {
	it('lists a choice for every remote tile, paused when not reported visible', () => {
		const tiles = [
			{ id: '3', kind: 'camera' as const, local: false },
			{ id: '5', kind: 'camera' as const, local: false },
			{ id: 'local-camera', kind: 'camera' as const, local: true }
		];
		const sizes = { '3': { width: 400, visible: true } };
		expect(layerChoices(tiles, sizes, 'x')).toEqual([
			{ mid: '3', layer: 'h' },
			{ mid: '5', layer: 'off' }
		]);
	});
	it('gives the focused tile f', () => {
		const tiles = [{ id: '3', kind: 'camera' as const, local: false }];
		expect(layerChoices(tiles, { '3': { width: 900, visible: true } }, '3')).toEqual([{ mid: '3', layer: 'f' }]);
	});
});

describe('arrangeTiles', () => {
	const t = (id: string, kind: 'camera' | 'screen', connectionId: string) => ({ id, kind, connectionId, fid: id, local: false });
	it('puts a screen share in the big tile', () => {
		const r = arrangeTiles([t('a', 'camera', 'ca'), t('s', 'screen', 'cb'), t('b', 'camera', 'cb')], 'ca', null);
		expect(r).toEqual({ main: 's', others: ['a', 'b'] });
	});
	it('else the active speaker, else the first', () => {
		const tiles = [t('a', 'camera', 'ca'), t('b', 'camera', 'cb')];
		expect(arrangeTiles(tiles, 'cb', null).main).toBe('b');
		expect(arrangeTiles(tiles, null, null).main).toBe('a');
		expect(arrangeTiles([], null, null)).toEqual({ main: null, others: [] });
	});
	it('a tile the user focused wins over all', () => {
		const tiles = [t('a', 'camera', 'ca'), t('s', 'screen', 'cb')];
		expect(arrangeTiles(tiles, 'cb', 'a').main).toBe('a');
		expect(arrangeTiles(tiles, 'cb', 'gone').main).toBe('s');
	});
});

describe('voiceItems (moderator actions on someone in a voice room)', () => {
	const base: VoiceSubject = {
		inRoom: 'c1',
		isMe: false,
		mute: true,
		deafen: true,
		move: true,
		serverMuted: false,
		serverDeaf: false,
		others: [
			{ id: 'c2', name: 'music' },
			{ id: 'c3', name: 'games' }
		]
	};
	it('offers nothing for someone not in a room, for oneself, or without the permissions', () => {
		expect(voiceItems({ ...base, inRoom: null })).toEqual([]);
		expect(voiceItems({ ...base, isMe: true })).toEqual([]);
		expect(voiceItems({ ...base, mute: false, deafen: false, move: false })).toEqual([]);
	});
	it('offers mute, deafen, move to each other channel and disconnect by permission', () => {
		expect(voiceItems(base).map((i) => voiceItemLabel(i, base))).toEqual(['Server mute', 'Server deafen', 'Move to music', 'Move to games', 'Disconnect from voice']);
		expect(voiceItems({ ...base, mute: false, move: false }).map((i) => voiceItemLabel(i, base))).toEqual(['Server deafen']);
	});
	it('turns the lines around once set', () => {
		expect(voiceItems({ ...base, serverMuted: true, serverDeaf: true, move: false }).map((i) => voiceItemLabel(i, { serverMuted: true, serverDeaf: true }))).toEqual(['Remove server mute', 'Remove server deafen']);
	});
});

describe('SpeakingMeter (the own indicator from the microphone level, §2.6)', () => {
	it('is on above the threshold, and stays on for a moment after the last loud sample', () => {
		const m = new SpeakingMeter();
		expect(m.push(0.001, 0)).toBe(false);
		expect(m.push(0.2, 100)).toBe(true);
		expect(m.push(0.001, 250)).toBe(true);
		expect(m.push(0.001, 700)).toBe(false);
	});
	it('does not flicker on a single quiet sample between two loud ones', () => {
		const m = new SpeakingMeter();
		m.push(0.3, 0);
		expect(m.push(0, 20)).toBe(true);
		expect(m.push(0.3, 40)).toBe(true);
	});
});

describe('MismatchCounter (§6.5: the SFU swapped streams)', () => {
	it('marks a track not verified after repeated mismatches, and verified again on a good frame', () => {
		const c = new MismatchCounter(3);
		expect(c.mismatch('1')).toBe(false);
		expect(c.mismatch('1')).toBe(false);
		expect(c.mismatch('1')).toBe(true);
		expect(c.bad()).toEqual(['1']);
		c.ok('1');
		expect(c.bad()).toEqual([]);
	});
	it('counts per track and a good frame resets the run', () => {
		const c = new MismatchCounter(2);
		c.mismatch('1');
		c.ok('1');
		c.mismatch('1');
		c.mismatch('2');
		expect(c.bad()).toEqual([]);
	});
});

describe('parseChosenDevices', () => {
	it('reads the saved choices and ignores anything else', () => {
		expect(parseChosenDevices('{"mic":"m1","camera":"c1","speaker":"s1"}')).toEqual({ mic: 'm1', camera: 'c1', speaker: 's1' });
		expect(parseChosenDevices('{"mic":5,"x":1}')).toEqual({ mic: '', camera: '', speaker: '' });
		expect(parseChosenDevices('not json')).toEqual({ mic: '', camera: '', speaker: '' });
		expect(parseChosenDevices(null)).toEqual({ mic: '', camera: '', speaker: '' });
	});
});

describe('roomMembers: own indicator and unverified', () => {
	it('shows the own ring from the local level (not when muted)', () => {
		const m = roomMembers([st('a@x'), st('b@x', { self_mute: true })], [], name, { own: 'conn-a@x', ownSpeaking: true });
		expect(m.map((x) => x.speaking)).toEqual([true, false]);
		const n = roomMembers([st('a@x', { self_mute: true })], [], name, { own: 'conn-a@x', ownSpeaking: true });
		expect(n[0].speaking).toBe(false);
	});
	it('marks people whose media failed the source check', () => {
		const m = roomMembers([st('a@x'), st('b@x')], [], name, { unverified: ['conn-b@x'] });
		expect(m.map((x) => x.unverified)).toEqual([false, true]);
	});
});

const call = (over: Partial<CallInfo> = {}): CallInfo => ({
	id: 'k1',
	channel_id: 'dm1',
	started_by: 'alice@x',
	started_at: 1_000_000,
	ended_at: null,
	ringing: ['bob@x'],
	participants: ['alice@x'],
	joined: ['alice@x'],
	declined: [],
	missed: [],
	...over
});

describe('reduceIncoming', () => {
	it('a ring shows the call, a stop for it clears it', () => {
		let list = reduceIncoming([], { type: 'ring', call: call(), muted: false }, 'bob@x');
		expect(list).toEqual([{ callId: 'k1', channel: 'dm1', from: 'alice@x', muted: false }]);
		list = reduceIncoming(list, { type: 'ring', call: call(), muted: true }, 'bob@x');
		expect(list).toEqual([{ callId: 'k1', channel: 'dm1', from: 'alice@x', muted: true }]);
		list = reduceIncoming(list, { type: 'ringStop', channelId: 'dm1', callId: 'other', reason: 'declined' }, 'bob@x');
		expect(list).toHaveLength(1);
		list = reduceIncoming(list, { type: 'ringStop', channelId: 'dm1', callId: 'k1', reason: 'declined' }, 'bob@x');
		expect(list).toEqual([]);
	});

	it('an update that no longer rings me, or the end of the call, clears it', () => {
		const start = reduceIncoming([], { type: 'ring', call: call(), muted: false }, 'bob@x');
		expect(reduceIncoming(start, { type: 'changed', name: 'call.update', call: call() }, 'bob@x')).toHaveLength(1);
		expect(reduceIncoming(start, { type: 'changed', name: 'call.update', call: call({ ringing: [] }) }, 'bob@x')).toEqual([]);
		expect(reduceIncoming(start, { type: 'changed', name: 'call.end', call: call({ ended_at: 5 }) }, 'bob@x')).toEqual([]);
	});

	it('a second call after a declined one rings again', () => {
		let list = reduceIncoming([], { type: 'ring', call: call(), muted: false }, 'bob@x');
		list = reduceIncoming(list, { type: 'ringStop', channelId: 'dm1', callId: 'k1', reason: 'declined' }, 'bob@x');
		list = reduceIncoming(list, { type: 'ring', call: call({ id: 'k2' }), muted: false }, 'bob@x');
		expect(list.map((i) => i.callId)).toEqual(['k2']);
	});

	it('the ready dispatch adds calls that ring me and drops those that do not', () => {
		const known = reduceIncoming([], { type: 'ring', call: call({ id: 'gone' }), muted: false }, 'bob@x');
		const list = reduceIncoming(known, { type: 'ready', calls: [call(), call({ id: 'k3', ringing: [] })] }, 'bob@x');
		expect(list).toEqual([{ callId: 'k1', channel: 'dm1', from: 'alice@x', muted: false }]);
	});

	it('a ring restored by ready stays silent when the host says it is muted', () => {
		const list = reduceIncoming([], { type: 'ready', calls: [call({ muted: true })] }, 'bob@x');
		expect(list).toEqual([{ callId: 'k1', channel: 'dm1', from: 'alice@x', muted: true }]);
		const loud = reduceIncoming(list, { type: 'ready', calls: [call({ muted: false })] }, 'bob@x');
		expect(loud[0].muted).toBe(false);
	});
});

describe('callRecordText', () => {
	const name = (f: string) => f.split('@')[0];
	const min = 60_000;
	it('names a call I missed, by its caller', () => {
		expect(callRecordText(call({ ended_at: 1_000_000 + 20_000, ringing: [], missed: ['bob@x'] }), 'bob@x', name)).toBe('Missed call from alice');
	});
	it('says how long a call that two joined lasted', () => {
		const c = call({ ended_at: 1_000_000 + 12 * min, ringing: [], joined: ['alice@x', 'bob@x'] });
		expect(callRecordText(c, 'bob@x', name)).toBe('Call, 12 minutes');
		expect(callRecordText({ ...c, ended_at: 1_000_000 + 30_000 }, 'bob@x', name)).toBe('Call, less than a minute');
		expect(callRecordText({ ...c, ended_at: 1_000_000 + 1 * min }, 'bob@x', name)).toBe('Call, 1 minute');
		expect(callRecordText({ ...c, ended_at: 1_000_000 + 75 * min }, 'bob@x', name)).toBe('Call, 1 h 15 min');
	});
	it('tells the caller about a call nobody answered', () => {
		expect(callRecordText(call({ ended_at: 1_000_000 + 40_000, ringing: [], missed: ['bob@x'] }), 'alice@x', name)).toBe('Call, no answer');
		expect(callRecordText(call({ ended_at: 1_000_000 + 40_000, ringing: [], declined: ['bob@x'] }), 'alice@x', name)).toBe('Call declined');
	});
});

describe('callEventOf', () => {
	it('turns the library events into call events and ignores the rest', () => {
		const live = [call()];
		expect(callEventOf({ type: 'voiceReady', host: 'h' }, () => live)).toEqual({ type: 'ready', calls: live });
		expect(callEventOf({ type: 'callRing', host: 'h', call: { id: 'k1' }, muted: true }, () => [])).toEqual({ type: 'ring', call: { id: 'k1' }, muted: true });
		expect(callEventOf({ type: 'callRingStop', host: 'h', channel_id: 'dm1', call_id: 'k1', reason: 'declined' }, () => [])).toEqual({ type: 'ringStop', channelId: 'dm1', callId: 'k1', reason: 'declined' });
		expect(callEventOf({ type: 'callChanged', host: 'h', name: 'call.end', call: { id: 'k1' } }, () => [])).toEqual({ type: 'changed', name: 'call.end', call: { id: 'k1' } });
		// Who went from a room, and whether they left or were lost.
		expect(callEventOf({ type: 'voiceStateRemoved', host: 'h', channel_id: 'dm1', connection_id: 'x', fid: 'a@x', reason: 'left' }, () => [])).toEqual({ type: 'left', channelId: 'dm1', connectionId: 'x', fid: 'a@x', reason: 'left' });
		expect(callEventOf({ type: 'voiceLost', host: 'h', channel_id: 'c1' }, () => [])).toBeNull();
	});
});
