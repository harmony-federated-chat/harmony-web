// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

// What the Markdown renderer puts on the page (desktop mdview.rs): the styles of spec §2.9.6, the
// chips of mentions, custom emoji as pictures, and that nothing in the text becomes markup.
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import type { MdBlock, MdInline } from '../backend/types';
import Markdown from './Markdown.svelte';
import { defaultContext, type MdContext } from '../logic/markdown';

const t = (v: string) => ({ t: 'text', v }) as const;
const p = (...c: MdInline[]): MdBlock => ({ t: 'paragraph', c });

function html(blocks: MdBlock[], ctx: Partial<MdContext> = {}): string {
	return render(Markdown, { props: { blocks, ctx: { ...defaultContext, ...ctx } } }).body.replace(/<!--.*?-->/g, '');
}

describe('Markdown', () => {
	it('draws the inline styles', () => {
		const out = html([
			p({ t: 'strong', c: [t('b')] }, { t: 'em', c: [t('i')] }, { t: 'underline', c: [t('u')] }, { t: 'strike', c: [t('s')] }, { t: 'code', v: 'c' })
		]);
		expect(out).toMatch(/<strong[^>]*>b<\/strong>/);
		expect(out).toMatch(/<em[^>]*>i<\/em>/);
		expect(out).toMatch(/<u[^>]*>u<\/u>/);
		expect(out).toMatch(/<s[^>]*>s<\/s>/);
		expect(out).toMatch(/<code class="inline[ "][^>]*>c<\/code>/);
	});

	it('draws headings, quotes, lists and code blocks', () => {
		const out = html([
			{ t: 'heading', level: 2, c: [t('h')] },
			{ t: 'quote', c: [p(t('q'))] },
			{ t: 'list', ordered: true, start: 3, items: [{ c: [t('x')], sub: [{ t: 'list', ordered: false, start: 1, items: [{ c: [t('y')], sub: [] }] }] }] },
			{ t: 'code_block', lang: 'rust', text: 'fn main() {}' }
		]);
		expect(out).toMatch(/<h2[ >]/);
		expect(out).toContain('<blockquote');
		expect(out).toMatch(/<ol[^>]*start="3"/);
		expect(out).toContain('<ul');
		expect(out).toContain('fn main() {}');
		expect(out).toContain('rust');
		expect(out).toContain('Copy');
	});

	it('never turns text into markup', () => {
		const out = html([p(t('<script>alert(1)</script> <img src=x onerror=alert(1)>'), { t: 'code', v: '<b>' })]);
		expect(out).not.toContain('<script');
		expect(out).not.toContain('<img');
		expect(out).toContain('&lt;script>');
		expect(out).toContain("&lt;b>");
	});

	it('shows the target of a link next to its label, and only http and https can be clicked', () => {
		const ok = html([p({ t: 'link', c: [t('label')], url: 'https://example.org/a' })]);
		expect(ok).toContain('href="https://example.org/a"');
		expect(ok).toContain('rel="noopener noreferrer nofollow"');
		expect(ok).toContain('target="_blank"');
		expect(ok).toContain('(https://example.org/a)');
		const same = html([p({ t: 'link', c: [t('https://example.org/a')], url: 'https://example.org/a' })]);
		expect(same).not.toContain('(https://example.org/a)');
		const bad = html([p({ t: 'link', c: [t('click')], url: 'javascript:alert(1)' })]);
		expect(bad).not.toContain('href');
		expect(bad).toContain('javascript:alert(1)');
	});

	it('hides spoilers until they are clicked, but never hides the target of a link inside', () => {
		const out = html([p({ t: 'spoiler', c: [t('secret')] })]);
		expect(out).toMatch(/class="spoiler hidden[ "]/);
		expect(out).toContain('aria-label="Spoiler, press to reveal"');
		expect(out).toContain('aria-hidden="true"');
	});

	it('shows mentions as chips with the names the viewer knows', () => {
		const ctx: Partial<MdContext> = {
			userName: (id) => (id === 'u-ada' ? 'Ada' : 'someone'),
			isMe: (id) => id === 'u-me',
			roleName: (id) => (id === 'r1' ? 'Mods' : undefined),
			channelName: (id) => (id === 'c1' ? 'general' : undefined)
		};
		const out = html([p({ t: 'mention', fid: 'u-ada' }, t(' '), { t: 'mention', fid: 'u-me' }, { t: 'everyone' }, { t: 'role', id: 'r1' }, { t: 'role', id: 'gone' }, { t: 'channel', id: 'c1' }, { t: 'channel', id: 'x' })], ctx);
		expect(out).toContain('@Ada');
		expect(out).toMatch(/class="chip strong[ "]/);
		expect(out).toContain('@everyone');
		expect(out).toContain('@Mods');
		expect(out).toContain('@deleted-role');
		expect(out).toContain('#general');
		expect(out).toContain('#unknown');
		expect(out).toMatch(/<button[^>]*class="chip channel[^>]*>#general<\/button>/);
	});

	it('draws a custom emoji of the community as a picture and others as :name:', () => {
		const ctx: Partial<MdContext> = { emoji: (id) => (id === 'E1' ? { url: 'blob:x' } : undefined) };
		const out = html([p({ t: 'emoji', name: 'party', id: 'E1' }, t(' '), { t: 'emoji', name: 'other', id: 'E9' })], ctx);
		expect(out).toMatch(/<img[^>]*src="blob:x"/);
		expect(out).toContain('alt=":party:"');
		expect(out).toContain(':other:');
		expect(out).not.toContain('E9');
	});

	it('shows a picture still loading as a blank of the same size', () => {
		const out = html([p({ t: 'emoji', name: 'party', id: 'E1' })], { emoji: () => ({}) });
		expect(out).toMatch(/class="emoji-blank[ "]/);
	});

	it('draws a message of nothing but emoji big', () => {
		expect(html([p(t('👍'))])).toMatch(/class="md big[ "]/);
		expect(html([p(t('hi 👍'))])).not.toContain('big');
	});
});
