// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { render } from 'svelte/server';
import { expect, it, vi } from 'vitest';
import RequestTexts from './RequestTexts.svelte';

vi.mock('../state/context', () => ({
	useApp: () => ({
		requestTexts: { c: [{ requestId: 'r', from: 'bob@b.test', text: '**hi** https://example.com <img>', sentAt: 0 }], bad: [{ requestId: 'r2', from: 'bob@b.test', text: 'late', sentAt: 1e20 }] },
		shownAt: () => ({ name: 'Bob', picture: undefined, seed: 'bob@b.test' })
	})
}));

it('the text of a request is shown plain, with where it is from', () => {
	const body = render(RequestTexts, { props: { conversationId: 'c' } }).body;
	expect(body).toContain('From the message request');
	expect(body).toContain('Bob');
	expect(body).toContain('**hi** https://example.com &lt;img>');
	expect(body).not.toMatch(/<a |<img/);
});

it('a conversation without one shows nothing', () => {
	expect(render(RequestTexts, { props: { conversationId: 'other' } }).body).not.toContain('From the message request');
});

it('a time no date can hold does not break the view', () => {
	expect(render(RequestTexts, { props: { conversationId: 'bad' } }).body).toContain('late');
});
