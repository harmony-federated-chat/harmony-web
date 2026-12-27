// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `approval.rs` tests, for the web.
import { afterEach, describe, expect, it, vi } from 'vitest';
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
				throw new Error('that device did not answer');
			}
		});
		ui.state = 'waiting';
		flow.event({ type: 'approval.code', code: '012345' });
		expect(ui.ownCode).toBe('012345');
		flow.event({ type: 'signin.new', notice: notice('s1') });
		await flow.compare('s1');
		expect(ui.busy).toBe(false);
		expect(ui.codes).toEqual({});
		expect(toasts).toEqual(['that device did not answer']);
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

	it('says that it knows the status before the sign-ins and the backup are in', async () => {
		const never = () => new Promise<never>(() => {});
		const { flow, ui } = setup({ approvalStatus: async () => 'waiting', waitingSignIns: never, backupStatus: never });
		const known = vi.fn();
		void flow.load(known);
		await vi.waitFor(() => expect(known).toHaveBeenCalled());
		expect(ui.state).toBe('waiting');
	});

	it('gives up on a status that does not come after 5 s, and takes it when it does', async () => {
		vi.useFakeTimers();
		let answer!: (s: string) => void;
		const { flow, ui, toasts } = setup({
			approvalStatus: () => new Promise((r) => (answer = r)),
			waitingSignIns: async () => [],
			backupStatus: async () => null
		});
		const known = vi.fn();
		const loading = flow.load(known);
		await vi.advanceTimersByTimeAsync(4_900);
		expect(known).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(200);
		expect(known).toHaveBeenCalled();
		expect(toasts).toEqual(['Could not check this device: the server does not answer']);
		answer('waiting');
		await loading;
		expect(ui.state).toBe('waiting');
		vi.useRealTimers();
	});

	it('does not let a late status replace what an event said since', async () => {
		let answer!: (s: string) => void;
		const { flow, ui } = setup({ approvalStatus: () => new Promise((r) => (answer = r)), waitingSignIns: async () => [] });
		const loading = flow.load();
		flow.event({ type: 'approval.changed', approval: 'approved' });
		answer('waiting');
		await loading;
		expect(ui.state).toBe('approved');
	});
});

describe('"Approve" pressed before the new device has asked', () => {
	// What core's `start_verification` says then (`harmony-client`, chat/approval.rs).
	const early = () => new Error('unexpected answer: that device has not asked for approval yet');

	/** A device that is not ready for the first `failures` tries. */
	function slow(failures: number, calls: Calls = {}) {
		vi.useFakeTimers();
		let tries = 0;
		const made = setup({
			startVerification: async () => {
				if (++tries <= failures) throw early();
				return '123456';
			},
			rejectSignIn: async () => {},
			...calls
		});
		made.flow.event({ type: 'signin.new', notice: notice('s1') });
		return { ...made, tries: () => tries };
	}

	afterEach(() => vi.useRealTimers());

	it('tries again every second until it has, and shows the code to compare', async () => {
		const approved: string[] = [];
		const { flow, ui, toasts, tries } = slow(3, { approveDevice: async (s: string) => void approved.push(s) });
		const done = flow.compare('s1');
		await vi.advanceTimersByTimeAsync(0);
		expect(ui.waiting).toBe(true);
		expect(ui.comparing).toBe('s1');
		expect(ui.busy, '"This wasn\'t me" stays usable').toBe(false);
		await vi.advanceTimersByTimeAsync(3000);
		await done;
		expect(tries()).toBe(4);
		expect(ui.codes).toEqual({ s1: '123456' });
		expect(ui.waiting).toBe(false);
		expect(ui.comparing).toBeNull();
		expect(toasts).toEqual([]);
		expect(approved, 'nothing is approved without the comparison').toEqual([]);
	});

	it('gives up after ten seconds and says so', async () => {
		const { flow, ui, toasts, tries } = slow(100);
		const done = flow.compare('s1');
		await vi.advanceTimersByTimeAsync(9999);
		expect(toasts).toEqual([]);
		await vi.advanceTimersByTimeAsync(1);
		await done;
		expect(tries()).toBe(11);
		expect(toasts).toEqual(['The new device is not ready yet. Try again in a moment.']);
		expect(ui.waiting).toBe(false);
		expect(ui.comparing).toBeNull();
		expect(ui.codes).toEqual({});
	});

	for (const [name, stop] of [
		['dismissing the notice', (f: ApprovalFlow) => f.dismiss('s1')],
		['"This wasn\'t me"', (f: ApprovalFlow) => f.notMe('s1')],
		['an approval from another device', (f: ApprovalFlow) => f.event({ type: 'signin.approved', session: 's1' })]
	] as const) {
		it(`stops trying after ${name}`, async () => {
			const { flow, ui, toasts, tries } = slow(100);
			const done = flow.compare('s1');
			await vi.advanceTimersByTimeAsync(1000);
			await stop(flow);
			await vi.advanceTimersByTimeAsync(20_000);
			await done;
			expect(tries()).toBe(2);
			expect(ui.waiting).toBe(false);
			expect(ui.comparing).toBeNull();
			expect(toasts).toEqual([]);
		});
	}

	it('drops an answer that comes after the notice was dismissed', async () => {
		let answer!: (code: string) => void;
		const { flow, ui } = slow(0, { startVerification: () => new Promise<string>((r) => (answer = r)) });
		const done = flow.compare('s1');
		flow.dismiss('s1');
		answer('123456');
		await done;
		expect(ui.codes).toEqual({});
	});

	it('does not repeat any other error', async () => {
		let tries = 0;
		const { flow, toasts } = slow(0, {
			startVerification: async () => {
				tries++;
				throw new Error('offline');
			}
		});
		await flow.compare('s1');
		expect(tries).toBe(1);
		expect(toasts).toEqual(['offline']);
	});
});
