// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { lastOwnToEdit, mayTakeFocus, startsTyping, pastedFiles } from './writing';
import type { Message } from '../backend/types';

const m = (id: string, authorId: string, extra: Partial<Message> = {}) => ({ id, authorId, delivery: 'sent', ...extra }) as Message;

describe('lastOwnToEdit', () => {
	it('is the last message of one’s own', () => {
		expect(lastOwnToEdit([m('1', 'me'), m('2', 'me'), m('3', 'you')], 'me')?.id).toBe('2');
		expect(lastOwnToEdit([m('3', 'you')], 'me')).toBeUndefined();
	});

	it('is nothing when the last own one may not be edited, rather than an older one', () => {
		for (const extra of [{ delivery: 'pending' }, { delivery: 'failed' }, { delivery: 'problem' }, { sticker: 's' }, { webhook: 'hook' }] as Partial<Message>[]) {
			expect(lastOwnToEdit([m('1', 'me'), m('2', 'me', extra)], 'me'), JSON.stringify(extra)).toBeUndefined();
		}
		expect(lastOwnToEdit([m('1', 'me', { delivery: 'unverified' })], 'me')?.id).toBe('1');
	});
});

describe('startsTyping', () => {
	const key = (k: string, extra: object = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, defaultPrevented: false, ...extra });
	const at = (field = false, overlay = false) => ({ field, overlay });

	it('takes a plain printable key outside a field', () => {
		for (const k of ['a', 'Å', '?', '7']) expect(startsTyping(key(k), at()), k).toBe(true);
	});

	it('leaves shortcuts, named keys, space, composing input and handled keys alone', () => {
		for (const e of [key('a', { ctrlKey: true }), key('a', { metaKey: true }), key('a', { altKey: true }), key('Enter'), key('Tab'), key('ArrowUp'), key('Dead'), key(' '), key('a', { isComposing: true }), key('a', { defaultPrevented: true })]) {
			expect(startsTyping(e, at()), JSON.stringify(e)).toBe(false);
		}
	});

	it('leaves a field and an open dialog or menu alone', () => {
		expect(startsTyping(key('a'), at(true))).toBe(false);
		expect(startsTyping(key('a'), at(false, true))).toBe(false);
	});
});

describe('mayTakeFocus', () => {
	const where = { touch: false, inField: false, overlay: false };

	it('takes the focus for an opened channel on a computer, not on a phone', () => {
		expect(mayTakeFocus('channel', where)).toBe(true);
		expect(mayTakeFocus('channel', { ...where, touch: true })).toBe(false);
	});

	it('takes it for something asked for on a phone too', () => {
		expect(mayTakeFocus('asked', { ...where, touch: true })).toBe(true);
	});

	it('never steals it from a dialog, or from a field typed in', () => {
		for (const why of ['channel', 'asked'] as const) {
			expect(mayTakeFocus(why, { ...where, overlay: true })).toBe(false);
		}
		expect(mayTakeFocus('channel', { ...where, inField: true })).toBe(false);
	});
});

describe('what a paste gives', () => {
	const file = (name: string, type: string) => ({ name, type }) as File;
	it('is the text when a program adds a picture of it, and else the files', () => {
		const picture = file('image.png', 'image/png');
		expect(pastedFiles([picture], 'a\tb')).toEqual([]);
		expect(pastedFiles([picture], '')).toEqual([picture]);
		const report = file('report.pdf', 'application/pdf');
		expect(pastedFiles([report], '/home/a/report.pdf')).toEqual([report]);
		const photo = file('IMG_1.jpg', 'image/jpeg');
		expect(pastedFiles([photo], 'IMG_1.jpg')).toEqual([photo]);
		expect(pastedFiles([], 'text')).toEqual([]);
	});
});
