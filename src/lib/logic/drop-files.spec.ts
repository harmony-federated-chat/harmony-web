// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import { droppedFiles, hasFiles } from './drop-files';

const file = (name: string) => ({ name }) as File;
const item = (kind: string, isDirectory: boolean, f: File | null) =>
	({ kind, webkitGetAsEntry: () => ({ isDirectory }), getAsFile: () => f }) as unknown as DataTransferItem;

describe('files dragged in', () => {
	it('are told apart from a dragged channel, community or text', () => {
		expect(hasFiles(['Files'])).toBe(true);
		expect(hasFiles(['text/uri-list', 'Files'])).toBe(true);
		expect(hasFiles(['text/plain'])).toBe(false);
		expect(hasFiles([])).toBe(false);
	});

	it('are the files that were dropped, and says when a folder was among them', () => {
		const a = file('a.png');
		const dir = file('Pictures');
		const text = item('string', false, null);
		expect(droppedFiles([item('file', false, a), text], [a])).toEqual({ files: [a], folder: false });
		expect(droppedFiles([item('file', false, a), item('file', true, dir)], [a, dir])).toEqual({ files: [a], folder: true });
	});

	it('come from the plain list where the browser gives no items', () => {
		const a = file('a.png');
		expect(droppedFiles([], [a])).toEqual({ files: [a], folder: false });
	});
});
