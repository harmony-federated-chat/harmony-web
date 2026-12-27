// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { Attachment, Message } from '../backend/types';
import { Files, DEFAULT_FILE_LIMIT, MAX_PREVIEW_BYTES, isImage, mayAttach, safeFileName, previewFrame } from './files';

// Ported from the desktop's files.rs tests.
const att = (id: string, mime: string, size: number): Attachment => ({ id, name: id, mime, size });
const msg = (attachments: Attachment[]) => ({ attachments }) as Message;

describe('attachment limits', () => {
	it('the spec limits are enforced', () => {
		expect(mayAttach(0, 0, 1, DEFAULT_FILE_LIMIT)).toBeNull();
		expect(mayAttach(9, 0, 1, DEFAULT_FILE_LIMIT)).toBeNull();
		expect(mayAttach(10, 0, 1, DEFAULT_FILE_LIMIT)).not.toBeNull();
		expect(mayAttach(8, 2, 1, DEFAULT_FILE_LIMIT)).not.toBeNull();
		// The server's limit, not one of the app's: at it and one byte over.
		const limit = { bytes: 52_481_520, megabytes: 50 };
		expect(mayAttach(0, 0, limit.bytes, limit)).toBeNull();
		expect(mayAttach(0, 0, limit.bytes + 1, limit)).toBe('That file is larger than 50 MB, the most this server takes.');
		// A server that says nothing: what went before still goes.
		expect(mayAttach(0, 0, 26_208_000, DEFAULT_FILE_LIMIT)).toBeNull();
		expect(mayAttach(0, 0, 26_208_001, DEFAULT_FILE_LIMIT)).toMatch(/larger than 25 MB/);
	});
	it('knows images', () => {
		expect(isImage('image/png')).toBe(true);
		expect(isImage('image/svg+xml')).toBe(false);
		expect(isImage('text/plain')).toBe(false);
	});
});

describe('previews and saves', () => {
	it('only small images get a preview and only once', () => {
		const f = new Files();
		const m = msg([att('img', 'image/png', 10), att('huge', 'image/png', MAX_PREVIEW_BYTES + 1), att('doc', 'text/plain', 1)]);
		const fetch = f.startPreviews([m]);
		expect(fetch.map((a) => a.id)).toEqual(['img']);
		expect(f.preview('img')).toEqual({ kind: 'loading' });
		expect(f.startPreviews([m])).toEqual([]);
		expect(f.preview('huge')).toBeUndefined();
		// On request, whatever the size.
		expect(f.startOne(att('huge', 'image/png', MAX_PREVIEW_BYTES + 1))).toBe(true);
		expect(f.startOne(att('huge', 'image/png', 1))).toBe(false);
	});

	it('a picture still on its way out is not fetched, and takes no place from the others', () => {
		const f = new Files();
		const sending = Array.from({ length: 4 }, (_, i) => att(`tmp:${i}.png`, 'image/png', 1));
		expect(f.startPreviews([msg([att('img', 'image/png', 1)]), msg(sending)]).map((a) => a.id)).toEqual(['img']);
		expect(f.preview('tmp:0.png')).toBeUndefined();
	});

	it('previews are fetched a few at a time and failures show', () => {
		const f = new Files();
		const m = msg(Array.from({ length: 6 }, (_, i) => att(`i${i}`, 'image/png', 1)));
		expect(f.startPreviews([m]).map((a) => a.id)).toEqual(['i5', 'i4', 'i3', 'i2']);
		f.previewDone('i5', { error: 'gone' });
		expect(f.preview('i5')).toEqual({ kind: 'failed', error: 'gone' });
		expect(f.startPreviews([m]).map((a) => a.id)).toEqual(['i1']);
		f.previewDone('i4', { url: 'blob:x' });
		expect(f.preview('i4')).toEqual({ kind: 'ready', url: 'blob:x' });
	});

	it('a save goes saving, then saved or failed', () => {
		const f = new Files();
		expect(f.beginSave('a')).toBe(true);
		expect(f.beginSave('a')).toBe(false);
		expect(f.save('a')).toEqual({ kind: 'saving' });
		f.saveDone('a', {});
		expect(f.save('a')).toEqual({ kind: 'saved' });
		f.saveDone('a', { error: 'disk full' });
		expect(f.save('a')).toEqual({ kind: 'failed', error: 'disk full' });
		expect(f.beginSave('a')).toBe(true);
	});

	it('file names are made safe', () => {
		expect(safeFileName('../../etc/passwd')).toBe('passwd');
		expect(safeFileName('C:\\x\\a.txt')).toBe('a.txt');
		expect(safeFileName('.bashrc')).toBe('bashrc');
		expect(safeFileName('  ')).toBe('file');
		expect(safeFileName('a\nb.txt')).toBe('a_b.txt');
	});
});

describe('the room of a picture before it is there', () => {
	it('is its size, fitted in 384 by 288 and never enlarged', () => {
		expect(previewFrame({ width: 1200, height: 600 })).toEqual({ width: 384, ratio: '1200 / 600' });
		expect(previewFrame({ width: 600, height: 1200 })).toEqual({ width: 144, ratio: '600 / 1200' });
		expect(previewFrame({ width: 40, height: 20 })).toEqual({ width: 40, ratio: '40 / 20' });
	});

	// The sender says the size, so it can be anything.
	it('is never higher than 288, and a size that fits no picture is not taken', () => {
		for (const size of [
			{ width: 1, height: 1_000_000 },
			{ width: 2, height: 3000 },
			{ width: 1_000_000, height: 1 },
			{ width: -40, height: 20 },
			{ width: 40.5, height: 20 },
			{ width: Infinity, height: 20 },
			{ width: NaN, height: 20 }
		]) {
			expect(previewFrame(size), JSON.stringify(size)).toEqual({ width: 384, ratio: '384 / 240' });
		}
		for (const { width, height } of [{ width: 3, height: 576 }, { width: 1, height: 288 }, { width: 7, height: 1999 }]) {
			const room = previewFrame({ width, height });
			expect((room.width * height) / width, `${width} x ${height}`).toBeLessThanOrEqual(288);
		}
	});

	it('is a fixed frame when the message does not say', () => {
		expect(previewFrame({})).toEqual({ width: 384, ratio: '384 / 240' });
		expect(previewFrame({ width: 0, height: 100 })).toEqual({ width: 384, ratio: '384 / 240' });
	});
});
