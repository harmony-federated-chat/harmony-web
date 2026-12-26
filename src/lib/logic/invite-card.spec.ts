// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import type { MdBlock, MdInline } from '../backend/types';
import { inviteLinks, loadsAlone } from './invite-card';

const link = (url: string): MdInline => ({ t: 'link', url, c: [{ t: 'text', v: url }] });
const para = (...c: MdInline[]): MdBlock => ({ t: 'paragraph', c });
const home = ['chat.example', 'web.example'];
const of = (...urls: string[]) => inviteLinks([para(...urls.map(link))], home);

describe('invite links of a message', () => {
	it('takes an invite of the own server, or of another one', () => {
		expect(of('https://chat.example/invite/abc')).toEqual([{ code: 'abc', host: null }]);
		expect(of('https://WEB.example/invite/abc/')).toEqual([{ code: 'abc', host: null }]);
		expect(of('https://other.example:8443/invite/abc')).toEqual([{ code: 'abc', host: 'other.example:8443' }]);
		expect(of('https://chat.example/invite/abc?host=other.example')).toEqual([{ code: 'abc', host: 'other.example' }]);
		expect(of('https://other.example/invite/abc?host=chat.example')).toEqual([{ code: 'abc', host: null }]);
		expect(of('http://localhost:2/invite/abc')).toEqual([{ code: 'abc', host: 'localhost:2' }]);
	});

	it('takes nothing else', () => {
		expect(
			of('http://chat.example/invite/abc', 'https://chat.example/invite/abc/signup', 'https://chat.example/invites/abc', 'https://chat.example/', 'ftp://chat.example/invite/a', 'https://chat.example/invite/a%2Fb', 'https://chat.example/invite/abc?host=a%2Fb', 'nonsense')
		).toEqual([]);
	});

	it('looks in lists, quotes, headings and formatting, but not in code or spoilers', () => {
		const at = (n: number) => link(`https://chat.example/invite/${n}`);
		const blocks: MdBlock[] = [
			{ t: 'code_block', lang: null, text: 'https://chat.example/invite/no' },
			para({ t: 'code', v: 'https://chat.example/invite/no' }, { t: 'spoiler', c: [at(9)] }),
			{ t: 'quote', c: [{ t: 'heading', level: 1, c: [{ t: 'strong', c: [at(1)] }] }] },
			{ t: 'list', ordered: false, start: 1, items: [{ c: [at(2)], sub: [para(at(3))] }] }
		];
		expect(inviteLinks(blocks, home).map((i) => i.code)).toEqual(['1', '2', '3']);
	});

	it('takes each invite once and at most three', () => {
		expect(of(...['a', 'a', 'b', 'c', 'd'].map((c) => `https://chat.example/invite/${c}`)).map((i) => i.code)).toEqual(['a', 'b', 'c']);
	});
});

describe('loading by itself', () => {
	const quiet = { connected: new Set(['friend.example']), request: false, blocked: false };
	it('is for the own server and the connected ones', () => {
		expect(loadsAlone({ code: 'a', host: null }, quiet)).toBe(true);
		expect(loadsAlone({ code: 'a', host: 'friend.example' }, quiet)).toBe(true);
		expect(loadsAlone({ code: 'a', host: 'other.example' }, quiet)).toBe(false);
	});
	it('is never for a message request or a blocked author', () => {
		expect(loadsAlone({ code: 'a', host: null }, { ...quiet, request: true })).toBe(false);
		expect(loadsAlone({ code: 'a', host: null }, { ...quiet, blocked: true })).toBe(false);
	});
});
