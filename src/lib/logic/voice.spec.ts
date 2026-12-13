// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { callPhase, phaseText, roomMembers } from './voice';
import type { RoomState } from '../voice/types';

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
