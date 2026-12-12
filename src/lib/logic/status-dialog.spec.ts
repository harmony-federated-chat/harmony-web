// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The cases of the desktop's `app/status.rs` tests, for the web.
import { describe, expect, it } from 'vitest';
import { noStatus, statusLine, type UserStatus } from './status';
import { StatusDialogFlow, initialStatusDialog } from './status-dialog';

const NOW = 1_700_000_000_000;

function setup(save: (s: UserStatus) => Promise<UserStatus> = async (s) => s) {
	const sent: UserStatus[] = [];
	const flow = new StatusDialogFlow(
		initialStatusDialog(),
		async (s) => {
			sent.push(s);
			return save(s);
		},
		() => NOW,
		() => 0
	);
	return { flow, ui: flow.ui, sent };
}

describe('the status dialog', () => {
	it('starts with the current status', () => {
		const { flow, ui } = setup();
		flow.open({ custom: { text: 'Writing docs' }, activity: null });
		expect(ui.open).toBe(true);
		expect(ui.form.text).toBe('Writing docs');
	});

	it('saving sends the form and closes with the result', async () => {
		const { flow, ui, sent } = setup();
		flow.open(noStatus());
		Object.assign(ui.form, { text: 'Out', expiry: '1h', kind: 'playing', activityText: 'Chess', emoji: { unicode: '🙂' } });
		const run = flow.save();
		expect(ui.busy).toBe(true);
		await run;
		expect(sent).toHaveLength(1);
		expect(sent[0].custom?.expiresAt).toBe(NOW + 3_600_000);
		expect(ui.open).toBe(false);
		expect(statusLine(sent[0], NOW)).toBe('🙂 Out');
	});

	it('a bad form shows an error and sends nothing', async () => {
		const { flow, ui, sent } = setup();
		flow.open(noStatus());
		ui.form.kind = 'playing';
		await flow.save();
		expect(ui.busy).toBe(false);
		expect(ui.error).not.toBeNull();
		expect(sent).toEqual([]);
		expect(ui.open).toBe(true);
	});

	it('a failed save keeps the dialog', async () => {
		const { flow, ui } = setup(async () => Promise.reject(new Error('no')));
		flow.open(noStatus());
		await flow.save();
		expect(ui.busy).toBe(false);
		expect(ui.error).toBe('no');
		expect(ui.open).toBe(true);
	});

	it('clear empties the form and sends an empty status', async () => {
		const { flow, ui, sent } = setup();
		flow.open({ custom: { text: 'x' }, activity: null });
		const run = flow.clear();
		expect(ui.form.text).toBe('');
		expect(ui.busy).toBe(true);
		await run;
		expect(sent).toEqual([noStatus()]);
		expect(ui.open).toBe(false);
	});
});
