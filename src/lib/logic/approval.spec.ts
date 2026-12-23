// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `approval.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import type { Backend } from '../backend/backend';
import type { SignInNotice } from '../backend/types';
import { ApprovalFlow, initialApproval, heldLine } from './approval';

const notice = (session: string, approved = false): SignInNotice => ({
	session,
	device: 'Phone',
	method: 'admin_link',
	at: 1_000,
	approved
});

type Calls = Partial<Record<keyof Backend, (...args: never[]) => Promise<unknown>>>;

function setup(calls: Calls = {}) {
	const toasts: string[] = [];
	const backend = calls as unknown as Backend;
	const flow = new ApprovalFlow(backend, initialApproval(), (t) => toasts.push(t));
	return { flow, ui: flow.ui, toasts };
}

describe('device approval', () => {
	it('announces a new sign-in; approving compares codes first, then approves and marks it', async () => {
		const approved: string[] = [];
		const { flow, ui } = setup({
			startVerification: async () => '123456',
			approveDevice: async (s: string) => void approved.push(s)
		});
		flow.event({ type: 'signin.new', notice: notice('s1') });
		flow.event({ type: 'signin.new', notice: notice('s2') });
		expect(ui.notices.map((n) => n.session)).toEqual(['s2', 's1']);

		await flow.approve('s1');
		expect(approved, 'no code shown, nothing approved').toEqual([]);
		await flow.compare('s1');
		expect(ui.codes).toEqual({ s1: '123456' });
		expect(ui.busy).toBe(false);
		await flow.approve('s1');
		expect(approved).toEqual(['s1']);
		expect(ui.notices.find((n) => n.session === 's1')?.approved).toBe(true);
		expect(ui.codes).toEqual({});

		// The same sign-in announced again is not listed twice; its approval sticks.
		flow.event({ type: 'signin.new', notice: notice('s1') });
		expect(ui.notices.length).toBe(2);
		expect(ui.notices.find((n) => n.session === 's1')?.approved).toBe(true);
		flow.dismiss('s1');
		expect(ui.notices.map((n) => n.session)).toEqual(['s2']);
	});

	it('marks a sign-in approved by another device', () => {
		const { flow, ui } = setup();
		flow.event({ type: 'signin.new', notice: notice('s1') });
		flow.event({ type: 'signin.approved', session: 's1' });
		expect(ui.notices[0].approved).toBe(true);
	});

	it("'This wasn't me' ends the session and drops the notice; a failure keeps it", async () => {
		let fail = false;
		const { flow, ui, toasts } = setup({
			rejectSignIn: async () => {
				if (fail) throw new Error('no');
			}
		});
		flow.event({ type: 'signin.new', notice: notice('s1') });
		await flow.notMe('s1');
		expect(ui.notices).toEqual([]);
		flow.event({ type: 'signin.new', notice: notice('s2') });
		fail = true;
		await flow.notMe('s2');
		expect(ui.notices.length, 'kept when it failed').toBe(1);
		expect(toasts).toEqual(['no']);
	});

	it('approves a waiting device with the recovery code', async () => {
		const codes: string[] = [];
		const { flow, ui } = setup({
			approveWithRecoveryCode: async (code: string) => {
				codes.push(code);
				if (code !== 'RIGHT') throw new Error('That recovery code is not right.');
			}
		});
		flow.event({ type: 'approval.changed', approval: 'waiting' });
		expect(ui.state).toBe('waiting');
		await flow.useRecovery();
		expect(codes, 'nothing typed, nothing sent').toEqual([]);
		ui.recovery = ' WRONG ';
		await flow.useRecovery();
		expect(codes).toEqual(['WRONG']);
		expect(ui.state).toBe('waiting');
		expect(ui.error).toContain('not right');
		ui.recovery = 'RIGHT';
		await flow.useRecovery();
		expect(ui.state).toBe('approved');
		expect(ui.recovery, 'the code is not kept').toBe('');
		expect(ui.error).toBeNull();
	});

	it('approves a waiting device with a passkey of the key backup', async () => {
		let fail = true;
		const { flow, ui } = setup({
			approveWithPasskey: async () => {
				if (fail) throw new Error('That passkey does not open the key backup.');
			}
		});
		ui.state = 'waiting';
		await flow.usePasskey();
		expect(ui.state).toBe('waiting');
		expect(ui.error).toContain('passkey');
		fail = false;
		await flow.usePasskey();
		expect(ui.state).toBe('approved');
		expect(ui.error).toBeNull();
	});

	it('shows the waiting device its code; a failed comparison is told', async () => {
		const { flow, ui, toasts } = setup({
			startVerification: async () => {
				throw new Error('has not asked for approval yet');
			}
		});
		ui.state = 'waiting';
		flow.event({ type: 'approval.code', code: '012345' });
		expect(ui.ownCode).toBe('012345');
		flow.event({ type: 'signin.new', notice: notice('s1') });
		await flow.compare('s1');
		expect(ui.busy).toBe(false);
		expect(ui.codes).toEqual({});
		expect(toasts).toEqual(['has not asked for approval yet']);
		flow.event({ type: 'approval.changed', approval: 'approved' });
		expect(ui.ownCode).toBeNull();
	});

	it('says why nothing is sent when a device without approval is in a chat', () => {
		const toasts: string[] = [];
		const flow = new ApprovalFlow({} as never, initialApproval(), (t) => toasts.push(t));
		flow.event({ type: 'signin.refused', userId: 'bob@b.example', mine: false, reason: 'unapproved', inCall: false, conversations: [] });
		flow.event({ type: 'signin.refused', userId: 'me@a.example', mine: true, reason: 'unapproved', inCall: false, conversations: [] });
		flow.event({ type: 'signin.refused', userId: 'eve@b.example', mine: false, reason: 'not_in_dm', inCall: false, conversations: [] });
		flow.event({ type: 'signin.refused', userId: 'eve@b.example', mine: false, reason: 'not_in_dm', inCall: true, conversations: [] });
		expect(toasts[0]).toContain('bob@b.example has a device');
		expect(toasts[1]).toContain('on your account');
		expect(toasts[2]).toContain('eve@b.example is in the encrypted group of a DM');
		expect(toasts.slice(0, 3).some((t) => t.includes('call'))).toBe(false);
		expect(toasts[3]).toContain('eve@b.example');
		expect(toasts[3]).toContain('Your call sends no sound or picture');
		flow.event({ type: 'signin.refused', userId: 'eve@b.example', mine: false, reason: 'not_member', inCall: false, conversations: [] });
		expect(toasts[4]).toContain('eve@b.example can read encrypted chats of a community');
		expect(toasts[4]).toContain('not a member');
		const unchecked = "Cannot check bob@b.example's device, their server does not answer. Nothing is sent there until it does.";
		for (const inCall of [false, true]) {
			flow.event({ type: 'signin.refused', userId: 'bob@b.example', mine: false, reason: 'unchecked', inCall, conversations: [] });
		}
		expect(toasts[5]).toBe(unchecked);
		expect(toasts[6]).toBe(`${unchecked} Your call sends no sound or picture until then.`);
	});

	it('names the chat that a notice is about', () => {
		const toasts: string[] = [];
		const flow = new ApprovalFlow({} as never, initialApproval(), (t) => toasts.push(t), (ids) => ids.map((i) => `#${i}`).join(', ') || undefined);
		const e = { type: 'signin.refused' as const, userId: 'bob@b.example', mine: false, reason: 'unapproved' as const, inCall: false };
		flow.event({ ...e, conversations: ['general'] });
		flow.event({ ...e, conversations: [] });
		expect(toasts[0]).toBe(`#general: ${toasts[1]}`);
	});

	it('says in the chat why nothing can be sent and what can be done', () => {
		const line = (reason: 'unapproved' | 'not_in_dm' | 'not_member' | 'unchecked', mine = false) =>
			heldLine({ userId: 'bob@b.example', mine, reason });
		for (const reason of ['unapproved', 'not_in_dm', 'not_member', 'unchecked'] as const) {
			expect(line(reason)).toMatch(/^Nothing can be sent here\./);
			expect(line(reason)).toContain('bob@b.example');
		}
		expect(line('unapproved')).toContain('approves or removes');
		expect(line('unapproved', true)).toContain('in the settings');
		expect(line('not_member')).toContain('admin');
	});

	it('waits again after another device started fresh, and can start fresh itself after asking', async () => {
		let fresh = 0;
		const { flow, ui } = setup({ startFresh: async () => void fresh++ });
		flow.event({ type: 'approval.changed', approval: 'waiting' });
		expect(ui.state).toBe('waiting');
		await flow.startFresh();
		expect(ui.freshArmed && !ui.busy && fresh === 0, 'asks first').toBe(true);
		await flow.startFresh();
		expect(fresh).toBe(1);
		expect(ui.state).toBe('approved');
		expect(ui.freshArmed).toBe(false);
	});

	it('an approved device starts fresh once confirmed, and says so when it fails', async () => {
		let fail = true;
		const { flow, ui } = setup({
			startFresh: async () => {
				if (fail) throw new Error('not confirmed');
			}
		});
		ui.state = 'approved';
		expect(await flow.confirmFresh()).toBe(false);
		expect(ui.error).toBe('not confirmed');
		fail = false;
		expect(await flow.confirmFresh()).toBe(true);
		expect(ui.error).toBe(null);
		expect(ui.freshArmed).toBe(false);
	});

	it('loads its own state, the backup and the waiting sign-ins at start', async () => {
		const { flow, ui } = setup({
			approvalStatus: async () => 'waiting',
			waitingSignIns: async () => [notice('new'), notice('old')],
			backupStatus: async () => ({ exists: true, hasPasskey: true, hasRecoveryCode: false })
		});
		await flow.load();
		expect(ui.state).toBe('waiting');
		expect(ui.notices.map((n) => n.session)).toEqual(['new', 'old']);
		expect(ui.backup).toEqual({ exists: true, hasPasskey: true, hasRecoveryCode: false });
	});
});
