// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// The AST of harmony-wasm's parseMarkdown (spec §2.9.6) and what the desktop's mdview.rs decides
// about it: which links can be clicked, spoiler numbers, a message of nothing but emoji.
import { describe, expect, it } from 'vitest';
import type { MdBlock, MdInline } from '../backend/types';
import { emojiOnly, numberSpoilers, parseDoc, plainOf, safeUrl } from './markdown';

const para = (...c: MdInline[]): MdBlock => ({ t: 'paragraph', c });

describe('parseDoc', () => {
	it('reads the JSON of the core parser', () => {
		const json = '[{"t":"paragraph","c":[{"t":"strong","c":[{"t":"text","v":"hi"}]}]}]';
		expect(parseDoc(json)).toEqual([{ t: 'paragraph', c: [{ t: 'strong', c: [{ t: 'text', v: 'hi' }] }] }]);
	});

	it('gives the text as it is when the JSON is unusable', () => {
		expect(parseDoc('nope', 'a <b>')).toEqual([{ t: 'paragraph', c: [{ t: 'text', v: 'a <b>' }] }]);
		expect(parseDoc('{"t":"paragraph"}', 'x')).toEqual([{ t: 'paragraph', c: [{ t: 'text', v: 'x' }] }]);
	});
});

describe('links', () => {
	it('can be clicked only when they go to http or https', () => {
		expect(safeUrl('https://example.org/a?b=c')).toBe('https://example.org/a?b=c');
		expect(safeUrl('http://example.org')).toBe('http://example.org');
		for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'harmony://x', 'file:///etc/passwd', '//evil', 'example.org', ' JaVaScRiPt:1', '']) {
			expect(safeUrl(bad)).toBeNull();
		}
	});
});

describe('spoilers', () => {
	it('are numbered in reading order, nested ones too', () => {
		const inner: MdInline = { t: 'spoiler', c: [{ t: 'text', v: 'in' }] };
		const a: MdInline = { t: 'spoiler', c: [inner] };
		const b: MdInline = { t: 'spoiler', c: [{ t: 'text', v: 'b' }] };
		const doc: MdBlock[] = [
			{ t: 'paragraph', c: [a] },
			{ t: 'quote', c: [{ t: 'paragraph', c: [b] }] },
			{ t: 'list', ordered: false, start: 1, items: [{ c: [], sub: [] }] }
		];
		const n = numberSpoilers(doc);
		expect([n.get(a), n.get(inner), n.get(b)]).toEqual([0, 1, 2]);
	});
});

describe('a message of nothing but emoji', () => {
	const text = (v: string) => ({ t: 'text', v }) as const;
	it('is one paragraph of Unicode or custom emoji and white space', () => {
		expect(emojiOnly([para(text('👍'))])).toBe(true);
		expect(emojiOnly([para(text('👍 🎉'), { t: 'emoji', name: 'party', id: 'E1' })])).toBe(true);
		expect(emojiOnly([para(text('🏳️‍🌈👨‍👩‍👧 1️⃣ 🇸🇪'))])).toBe(true);
		expect(emojiOnly([para({ t: 'emoji', name: 'a', id: 'E1' })])).toBe(true);
	});
	it('is not so with words, other nodes or several blocks', () => {
		expect(emojiOnly([para(text('hi 👍'))])).toBe(false);
		expect(emojiOnly([para(text('👍'), { t: 'strong', c: [text('👍')] })])).toBe(false);
		expect(emojiOnly([para(text('👍')), para(text('👍'))])).toBe(false);
		expect(emojiOnly([para(text('  '))])).toBe(false);
		expect(emojiOnly([para(text('1'))])).toBe(false);
		expect(emojiOnly([])).toBe(false);
	});
});

describe('plainOf', () => {
	it('joins the text of some inlines', () => {
		expect(plainOf([{ t: 'text', v: 'a ' }, { t: 'strong', c: [{ t: 'text', v: 'b' }] }, { t: 'code', v: ' c' }, { t: 'br' }])).toBe('a b c\n');
	});
});
