// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// Code-block colouring: the spans of the lazy-loaded highlighter (harmony-highlight-wasm) as data
// for elements, and the plain code shown while it loads or when it can't.
import { describe, expect, it, vi } from 'vitest';
import { createHighlighter, parseSpans, plainSpans, spanStyle } from './highlight';

describe('parseSpans', () => {
	it('reads the JSON of highlightCode', () => {
		const json = '[{"t":"fn","c":"#cc99cc","b":true},{"t":" main"},{"t":"x","c":"#ffffff","i":true}]';
		expect(parseSpans(json, 'fn mainx')).toEqual([
			{ t: 'fn', c: '#cc99cc', b: true, i: false },
			{ t: ' main', i: false, b: false },
			{ t: 'x', c: '#ffffff', b: false, i: true },
		]);
	});

	it('falls back to plain code when the JSON is unusable or does not give back the text', () => {
		expect(parseSpans('nope', 'a<b>')).toEqual(plainSpans('a<b>'));
		expect(parseSpans('{"t":"a"}', 'a')).toEqual(plainSpans('a'));
		expect(parseSpans('[{"t":"b"}]', 'a')).toEqual(plainSpans('a'));
		expect(parseSpans('[{"c":"#fff"}]', '')).toEqual(plainSpans(''));
	});

	it('drops colours that are not #rrggbb, so nothing but a colour reaches a style', () => {
		const spans = parseSpans('[{"t":"a","c":"red; background:url(x)"}]', 'a');
		expect(spans).toEqual([{ t: 'a', b: false, i: false }]);
	});
});

describe('spanStyle', () => {
	it('gives the colour, bold and italic of a span', () => {
		expect(spanStyle({ t: 'a', c: '#112233', b: true, i: true })).toBe('color:#112233;font-weight:bold;font-style:italic');
		expect(spanStyle({ t: 'a', b: false, i: false })).toBe('');
	});
});

describe('createHighlighter', () => {
	const mod = { highlightCode: (lang: string, code: string) => JSON.stringify([{ t: code.slice(0, 1), c: '#010203' }, { t: code.slice(1) }, ...(lang === 'bad' ? [{ t: '!' }] : [])]) };

	it('loads the module only for the first code that has a language, once', async () => {
		const load = vi.fn(async () => mod);
		const h = createHighlighter(load);
		expect(await h.spans(undefined, 'plain')).toEqual(plainSpans('plain'));
		expect(await h.spans('', 'plain')).toEqual(plainSpans('plain'));
		expect(load).not.toHaveBeenCalled();
		expect(await h.spans('rust', 'fn')).toEqual([
			{ t: 'f', c: '#010203', b: false, i: false },
			{ t: 'n', b: false, i: false },
		]);
		// The spans' text does not join to the code: plain.
		expect(await h.spans('bad', 'x')).toEqual(plainSpans('x'));
		expect(load).toHaveBeenCalledTimes(1);
	});

	it('stays plain when the module cannot be loaded, and tries again later', async () => {
		const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ highlightCode: (_: string, c: string) => JSON.stringify([{ t: c, c: '#aabbcc' }]) });
		const h = createHighlighter(load);
		expect(await h.spans('rust', 'fn')).toEqual(plainSpans('fn'));
		expect((await h.spans('rust', 'fn'))[0].c).toBe('#aabbcc');
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('stays plain when highlighting throws', async () => {
		const h = createHighlighter(async () => ({
			highlightCode: () => {
				throw new Error('boom');
			},
		}));
		expect(await h.spans('rust', 'fn')).toEqual(plainSpans('fn'));
	});
});
