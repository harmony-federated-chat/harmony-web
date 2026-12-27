// SPDX-FileCopyrightText: 2026 Harmony contributors
// SPDX-License-Identifier: Apache-2.0 OR MIT

import { describe, expect, it } from 'vitest';
import {
	commandQuery,
	completeCommand,
	filterCommands,
	parseCommand,
	commandText,
	channelPicks,
	channelSuggestions,
	namingChannels,
	mentionsIn,
	resolve,
	suggestions,
	toDisplay,
	tokenizeMentions,
	type Mentionable
} from './mentions';

// Ported from the desktop's richtext.rs and state_tests.rs (mentions) tests.
const user = (id: string, name: string): Mentionable => ({ kind: 'user', id, name });
const role = (id: string, name: string): Mentionable => ({ kind: 'role', id, name });
const everyone: Mentionable = { kind: 'everyone', id: '', name: 'everyone' };
const names = (v: Mentionable[]) => v.map((m) => m.name);

const people = [user('ada@x.org', 'Ada'), user('adam@x.org', 'Adam Smith'), user('bob@x.org', 'Bob')];
const withRoles = [...people, role('r1', 'Mods'), role('r2', 'Staff'), everyone];

describe('resolve', () => {
	it('turns @Name into <@fid> and collects who is mentioned', () => {
		const r = resolve('hi @Ada and @bob, @Ada again @everyone', [...people, everyone]);
		expect(r.text).toBe('hi <@ada@x.org> and <@bob@x.org>, <@ada@x.org> again @everyone');
		expect(r.users).toEqual(['ada@x.org', 'bob@x.org']);
		expect(r.roles).toEqual([]);
		expect(r.everyone).toBe(true);
	});

	it('a longer name wins and a name prefix is not a mention', () => {
		const r = resolve('@Adam Smith, @Adamant', people);
		expect(r.users).toEqual(['adam@x.org']);
		expect(r.text).toBe('<@adam@x.org>, @Adamant');
	});

	it('a role resolves to its id; the longest match wins across kinds', () => {
		const r = resolve('hi @Mods', withRoles);
		expect(r.text).toBe('hi <@&r1>');
		expect(r.roles).toEqual(['r1']);
		const both = resolve('@Mods Extra @Bob', [...withRoles, role('r9', 'Mods Extra')]);
		expect(both.text).toBe('<@&r9> <@bob@x.org>');
		expect(both.users).toEqual(['bob@x.org']);
	});

	it('is left as text where it is not at a word start or is code', () => {
		expect(resolve('mail me@Ada', people).text).toBe('mail me@Ada');
		expect(resolve('`@Ada`', people).users).toEqual([]);
		expect(resolve('```\n@Ada\n```', people).text).toBe('```\n@Ada\n```');
		expect(resolve('(@Ada)', people).text).toBe('(<@ada@x.org>)');
		const code = resolve('`@Mods` @Mods', withRoles);
		expect(code.text).toBe('`@Mods` <@&r1>');
		expect(code.roles).toEqual(['r1']);
		expect(resolve('@everyone', []).everyone).toBe(true);
	});

	it('a role that is not offered stays plain text', () => {
		expect(resolve('@Staff', [...people, role('r1', 'Mods')]).text).toBe('@Staff');
	});
});

describe('display form', () => {
	it('round-trips, and keeps what it does not know', () => {
		const r = resolve('hi @Bob', people);
		expect(toDisplay(r.text, (u) => (u === 'bob@x.org' ? 'Bob' : undefined), () => undefined)).toBe('hi @Bob');
		expect(toDisplay('hi <@&r1> <@&gone> <@zed>', () => undefined, (r) => (r === 'r1' ? 'Mods' : undefined))).toBe('hi @Mods <@&gone> <@zed>');
	});

	it('tokenizes mentions, roles and everyone, but not code', () => {
		expect(tokenizeMentions('a <@ada@x.org> <@&r1> @everyone `<@bob>`')).toEqual([
			{ kind: 'text', text: 'a ' },
			{ kind: 'user', id: 'ada@x.org' },
			{ kind: 'text', text: ' ' },
			{ kind: 'role', id: 'r1' },
			{ kind: 'text', text: ' ' },
			{ kind: 'everyone' },
			{ kind: 'text', text: ' `<@bob>`' }
		]);
	});

	it('mentionsIn lists the users, roles and everyone of a text, not those in code', () => {
		expect(mentionsIn('<@&r1> <@&r1> <@a@x> @everyone')).toEqual({ users: ['a@x'], roles: ['r1'], everyone: true });
		expect(mentionsIn('`<@&r1>`').roles).toEqual([]);
	});
});

describe('suggestions', () => {
	it('rank prefix first, then word starts, then contains', () => {
		expect(names(suggestions('ad', people, 8))).toEqual(['Ada', 'Adam Smith']);
		expect(names(suggestions('smi', people, 8))).toEqual(['Adam Smith']);
		expect(suggestions('', people, 2)).toHaveLength(2);
		expect(suggestions('zzz', people, 5)).toEqual([]);
	});

	it('include roles after people, and everyone first for a typed prefix, last for none', () => {
		expect(names(suggestions('', withRoles, 8))).toEqual(['Ada', 'Adam Smith', 'Bob', 'Mods', 'Staff', 'everyone']);
		expect(names(suggestions('e', withRoles, 8))[0]).toBe('everyone');
		expect(names(suggestions('mod', withRoles, 8))).toEqual(['Mods']);
	});

	it('many people leave room for roles', () => {
		const many = [...Array.from({ length: 12 }, (_, i) => user(`u${i}@x`, `Person${String(i).padStart(2, '0')}`)), role('r1', 'Person Mods'), role('r2', 'Person Staff')];
		const got = suggestions('person', many, 8);
		expect(got).toHaveLength(8);
		expect(names(got.slice(6))).toEqual(['Person Mods', 'Person Staff']);
	});
});

describe('commands', () => {
	const cmd = (name: string) => ({ bot: 'bot@x', name, description: '', options: [] });
	it('the query is the word after a / at the very start', () => {
		expect(commandQuery('/')).toBe('');
		expect(commandQuery('/ro')).toBe('ro');
		expect(commandQuery('/roll sides')).toBeNull();
		expect(commandQuery('hi /ro')).toBeNull();
		expect(commandQuery('')).toBeNull();
	});
	it('filters by prefix, then contains, at most the limit', () => {
		const all = [cmd('roll'), cmd('patrol'), cmd('rank'), cmd('help')];
		expect(filterCommands(all, 'ro', 8).map((c) => c.name)).toEqual(['roll', 'patrol']);
		expect(filterCommands(all, '', 2)).toHaveLength(2);
		expect(filterCommands(all, 'zz', 8)).toEqual([]);
	});
	it('picking replaces the typed /query', () => {
		expect(completeCommand('/ro', 3, 'roll')).toEqual({ value: '/roll ', cursor: 6 });
	});
});

describe('reading a typed command (desktop `integrations.rs`)', () => {
	const roll = { bot: 'bot@x', name: 'roll', description: '', options: [{ name: 'sides', description: '', type: 'number', required: false }, { name: 'note', description: '', type: 'string', required: false }] };
	it('a command is read with its options', () => {
		const u = parseCommand([roll], '/roll sides:6 note:for the dragon')!;
		expect(u.bot).toBe('bot@x');
		expect(u.name).toBe('roll');
		expect(u.options).toEqual([['sides', 6], ['note', 'for the dragon']]);
		expect(commandText(u)).toBe('/roll sides:6 note:for the dragon');
		expect(parseCommand([roll], '/roll')!.options).toEqual([]);
	});
	it('unknown or malformed commands are normal text', () => {
		const only = { ...roll, options: [roll.options[0]] };
		expect(parseCommand([only], '/nope')).toBeNull();
		expect(parseCommand([only], 'roll')).toBeNull();
		expect(parseCommand([only], '/roll sides:many')).toBeNull();
		// Words that are not options of the command cannot be values of nothing.
		expect(parseCommand([only], '/roll please')).toBeNull();
		expect(parseCommand([only], '/roll color:red')).toBeNull();
	});
});

describe('channel links', () => {
	const channels = [
		{ id: 'c1', name: 'general' },
		{ id: 'c2', name: 'general-chat' },
		{ id: 'c3', name: 'Voice lounge' },
		{ id: 'c4', name: 'general' }
	];
	const link = (text: string, picks: [string, string][] = []) => resolve(text, people, channels, picks).text;

	it('turns #name into <#id>, the longest name first and the first of two with a name', () => {
		expect(link('see #general, #General-Chat and #voice lounge')).toBe('see <#c1>, <#c2> and <#c3>');
		expect(link('(#general) @Bob')).toBe('(<#c1>) <@bob@x.org>');
	});

	it('leaves code, headings, words and unknown names alone', () => {
		const text = '`#general`\n```\n#general\n```\n# general\nnr#general #generals #nope';
		expect(link(text)).toBe(text);
	});

	it('takes the channel that was picked from the list', () => {
		expect(link('#general', [['general', 'c4']])).toBe('<#c4>');
		expect(link('#general #general #general', [['general', 'c1'], ['general', 'c4']])).toBe('<#c1> <#c4> <#c4>');
		// A pick that is no such channel any more.
		expect(link('#general', [['general', 'gone']])).toBe('<#c1>');
	});

	it('shows #name again for editing and remembers which channel it was', () => {
		const nameOf = (id: string) => channels.find((c) => c.id === id)?.name;
		const content = 'in <#c4> and `<#c1>`, not <#zz>';
		expect(toDisplay(content, () => undefined, () => undefined, nameOf)).toBe('in #general and `<#c1>`, not <#zz>');
		expect(channelPicks(content, nameOf)).toEqual([['general', 'c4']]);
		expect(link(toDisplay(content, () => undefined, () => undefined, nameOf), channelPicks(content, nameOf))).toBe(content);
	});

	it('names the channels in a plain text, whatever the name contains', () => {
		const strip = (s: string) => s.replace(/_/g, '');
		const nameOf = (id: string) => (id === 'c1' ? '_dev_' : undefined);
		expect(namingChannels('_in_ <#c1> and <#zz>', nameOf, strip)).toBe('in #_dev_ and #unknown');
	});

	it('suggests channels in the order of the list, filtered', () => {
		expect(channelSuggestions('', channels).map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
		expect(channelSuggestions('LOU', channels).map((c) => c.id)).toEqual(['c3']);
		expect(channelSuggestions('gen', channels, 2).map((c) => c.id)).toEqual(['c1', 'c2']);
	});
});
